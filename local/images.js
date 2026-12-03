import fs from 'node:fs/promises';
import sharp from 'sharp';
import { SaxesParser } from 'saxes';
import { Diagnostic } from './diagnostics.js';

const invalid = message => new Diagnostic('IMAGE_INVALID', message, 422);
const tags = new Set('svg g path rect circle ellipse line polyline polygon defs linearGradient radialGradient stop clipPath title desc'.split(' '));
const attrs = new Set('xmlns id width height viewBox preserveAspectRatio x y x1 y1 x2 y2 cx cy r rx ry fx fy d points transform fill stroke stroke-width stroke-linecap stroke-linejoin stroke-dasharray fill-rule clip-rule clip-path opacity fill-opacity stroke-opacity offset stop-color stop-opacity gradientUnits gradientTransform'.split(' '));

async function passiveSVG(file) {
  if (file.size > 8 * 1024 ** 2) throw invalid('SVG exceeds the 8 MiB vector inspection limit.');
  const parser = new SaxesParser();
  for (const event of ['doctype','processinginstruction']) parser.on(event, () => { throw invalid('SVG must be self-contained passive artwork.'); });
  parser.on('opentag', node => {
    if (!tags.has(node.name)) throw invalid(`Unsupported SVG element: ${node.name}`);
    for (const [k,v] of Object.entries(node.attributes)) {
      if (!attrs.has(k) || /[\\\u0000-\u001f]/.test(v) || (k === 'xmlns' && v !== 'http://www.w3.org/2000/svg') ||
          (/url|[:;]/i.test(v) && k !== 'xmlns' && !/^url\(#[\w-]+\)$/.test(v))) throw invalid(`Unsupported SVG attribute: ${k}`);
    }
  });
  parser.write(await fs.readFile(file.path, 'utf8')).close();
}
export async function inspectImage(file) {
  try {
    // Identify raster signatures first. XML is restricted before any native SVG decode.
    const fd = await fs.open(file.path, 'r'); const header = Buffer.alloc(16);
    try { await fd.read(header, 0, 16, 0); } finally { await fd.close(); }
    let format;
    if (header.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex'))) format = 'png';
    else if (header[0] === 255 && header[1] === 216 && header[2] === 255) format = 'jpeg';
    else if (header.toString('ascii',0,4) === 'RIFF' && header.toString('ascii',8,12) === 'WEBP') format = 'webp';
    else if (/^GIF8[79]a/.test(header.toString('ascii'))) format = 'gif';
    else { await passiveSVG(file); format = 'svg'; }
    const image = sharp(file.path, { limitInputPixels: 64 * 1024 ** 2, failOn: 'warning' });
    const m = await image.metadata();
    if (m.format !== format || (m.pages ?? 1) > 1) throw invalid('Expected a supported still image.');
    await image.resize(1,1).png().toBuffer(); // exercise the decoder, not just its header
    return { format, width: m.width, height: m.height };
  } catch (e) { throw e instanceof Diagnostic ? e : invalid('Unreadable or unsupported artwork. Use PNG, JPEG, WebP, still GIF, or passive SVG.'); }
}
