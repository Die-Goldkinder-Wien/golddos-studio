import { createHash } from 'node:crypto';
import { Diagnostic } from './diagnostics.js';

export const MAX_BYTES = 1024 * 1024;
const bom = Buffer.from([0xef, 0xbb, 0xbf]);
const unsupported = () => new Diagnostic('UNSUPPORTED_TEXT', 'Use a UTF-8 text file with consistent line endings.', 415);
export const tooLarge = () => new Diagnostic('TOO_LARGE', 'This document exceeds the 1 MiB editing limit.', 413);
export const revision = bytes => createHash('sha256').update(bytes).digest('hex');

// A browser textarea uses LF internally. Preserve the file's BOM and newline style on save.
export function decode(bytes) {
  let text;
  try { text = new TextDecoder('utf-8', { fatal: true }).decode(bytes); }
  catch { throw unsupported(); }
  if (/[\x00-\x08\x0b\x0c\x0e-\x1f]/u.test(text)) throw unsupported();
  const styles = new Set(text.match(/\r\n|\r|\n/g));
  if (styles.size > 1) throw unsupported();
  return { text: text.replace(/\r\n?/g, '\n'), eol: [...styles][0] ?? '\n', bom: bytes.subarray(0, 3).equals(bom) };
}

export function encode(text, format) {
  if (typeof text !== 'string' || !text.isWellFormed() || /[\x00-\x08\x0b-\x1f]/u.test(text)) throw unsupported();
  const bytes = Buffer.from((format.bom ? '\uFEFF' : '') + text.replaceAll('\n', format.eol));
  if (bytes.length > MAX_BYTES) throw tooLarge();
  return bytes;
}
