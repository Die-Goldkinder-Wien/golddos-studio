import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { Diagnostic, diagnostic } from './diagnostics.js';
import { MAX_BYTES } from './text.js';
import { contentProject } from './content.js';
import { stream } from './blobs.js';
import { pipeline } from 'node:stream/promises';
import { endpoints, listenOptions } from './network.js';

const assets = new Map([
  ['/', ['index.html', 'text/html']],
  ['/ui.js', ['ui.js', 'text/javascript']],
  ['/draft.js', ['draft.js', 'text/javascript']],
  ['/preview.js', ['preview.js', 'text/javascript']],
  ['/http-uuid.js', ['http-uuid.js', 'text/javascript']],
  ['/authoring.js', ['authoring.js', 'text/javascript']],
  ['/production.js', ['production.js', 'text/javascript']],
  ['/definition-form.js', ['definition-form.js', 'text/javascript']],
  ['/studio.css', ['studio.css', 'text/css']]
]);
const json = (res, status, value) => {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(value));
};

async function body(req) {
  if (req.headers['content-type']?.split(';')[0] !== 'application/json') {
    throw new Diagnostic('JSON_REQUIRED', 'Send a JSON document.', 415);
  }
  const limit = MAX_BYTES * 6 + 1024; // Includes JSON's escaped representation.
  const chunks = [];
  let length = 0;
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    length += chunk.length;
    if (length > limit) {
      req.resume();
      throw new Diagnostic('TOO_LARGE', 'Request exceeds the workspace limit.', 413);
    }
    chunks.push(chunk);
  }
  try {
    const data = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks)));
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error();
    return data;
  } catch { throw new Diagnostic('BAD_REQUEST', 'Invalid JSON request.'); }
}

const types = { js: 'text/javascript', css: 'text/css', json: 'application/json', svg: 'image/svg+xml',
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', avif: 'image/avif' };
export async function serve(workspace, engine, { exportDirectory, host, port } = {}) {
  const listen = listenOptions({ host, port });
  const token = randomBytes(32).toString('base64url');
  const previewGrant = randomBytes(32).toString('base64url');
  const project = engine && await contentProject(workspace, engine);
  let releaseRequired = false;
  const missingRelease = async () => {
    releaseRequired ||= (await workspace.list()).some(entry => entry.name === 'manifest.json');
    return releaseRequired;
  };
  let endpoint;
  const server = createServer(async (req, res) => {
    let path;
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' blob: data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'");
    try {
      const origin = endpoint.requestOrigin(req.headers.host);
      if (!origin || (req.headers.origin !== undefined && req.headers.origin !== origin) ||
          req.headers['sec-fetch-site'] === 'cross-site' || (req.method !== 'GET' && req.headers.origin !== origin)) {
        throw new Diagnostic('ORIGIN_DENIED', 'Use the Studio host and port from the launch link.', 403);
      }
      const url = new URL(req.url, origin);
      if (url.origin !== origin) throw new Diagnostic('BAD_REQUEST', 'Expected a local URL.');
      const route = url.pathname;
      if (route.startsWith('/api/') && req.headers.authorization !== `Bearer ${token}`) {
        throw new Diagnostic('ACCESS_DENIED', 'Open the workspace link printed by the local service.', 403);
      }
      path = url.searchParams.get('path') ?? '';
      if (req.method === 'GET') {
        if (route === '/api/project') {
          if (!project) return json(res, 200, { name: workspace.name, ...(await missingRelease() && { mode: 'missing-engine', readOnly: true }) });
          const info = await project.inspect();
          res.setHeader('Set-Cookie', `gdpreview${server.address().port}=${previewGrant}; Path=/dev/; HttpOnly; SameSite=Strict`);
          return json(res, 200, { name: workspace.name, exportDirectory, ...info });
        }
        if (project && route === '/api/asset-notes') return json(res,200,await project.notes());
        if (route === '/api/files') return json(res, 200, await workspace.list(path));
        if (route === '/api/document') return json(res, 200, await workspace.read(path));
        if (project && (route === '/dev/config.json' || route.startsWith('/dev/published/'))) {
          if (!req.headers.cookie?.split(/;\s*/).includes(`gdpreview${server.address().port}=${previewGrant}`)) {
            throw new Diagnostic('PREVIEW_ACCESS', 'Open preview from the authorised Studio workspace.', 403);
          }
          if (route === '/dev/config.json' && project.config()) return json(res, 200, { allowedOrigins: [origin], ...project.config() });
          const [, id, file] = /^\/dev\/published\/([a-f0-9]{64})\/(.+)$/.exec(route) ?? [];
          const bytes = project.resource(id, file);
          if (!bytes) throw new Diagnostic('NOT_FOUND', 'No such published resource.', 404);
          // Project bytes are data even if a manifest happens to name an HTML or JS file.
          const mime = types[file.split('.').at(-1)];
          res.setHeader('Content-Security-Policy', "sandbox; default-src 'none'");
          res.setHeader('Content-Type', mime === 'application/json' || mime?.startsWith('image/') ? mime : 'application/octet-stream');
          res.setHeader('Content-Length', bytes.size);
          await pipeline(stream(bytes),res); return;
        }
        const installed = engine?.staticFile(route);
        if (installed) {
          const bytes = await installed;
          if (route === '/dev/') {
            res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' blob:; connect-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'");
            // The installed Engine bridge also calls crypto.randomUUID(). Load
            // the HTTP fallback in this separate tab before its entry module.
            res.setHeader('Content-Type', 'text/html');
            return res.end(bytes.toString('utf8').replace('</head>', '<script src="/http-uuid.js"></script></head>'));
          }
          res.setHeader('Content-Type', types[route.split('.').at(-1)]);
          return res.end(bytes);
        }
        if (assets.has(route)) {
          const [name, type] = assets.get(route);
          const bytes = await readFile(new URL(`../app/${name}`, import.meta.url));
          res.writeHead(200, { 'Content-Type': `${type}; charset=utf-8` });
          return res.end(bytes);
        }
      } else if (req.method === 'PUT' && route === '/api/document') {
        if (!project && await missingRelease()) throw new Diagnostic('ENGINE_REQUIRED', 'Select a trusted Engine release to edit this Content Project.', 409);
        const { revision, text } = await body(req);
        return json(res, 200, await (project ?? workspace).save(path, revision, text));
      } else if (project && req.method === 'POST' && route === '/api/validate') {
        const { text } = await body(req);
        return json(res, 200, await project.validate({ path, text }) ??
          { status: 'pending', diagnostics: [], message: 'No runtime manifest in this directory.' });
      } else if (project && req.method === 'PUT' && route === '/api/asset-file') {
        if (req.headers['content-type'] !== 'application/octet-stream') throw new Diagnostic('BINARY_REQUIRED','Select a media file.',415);
        return json(res,200,await project.replace({ id:url.searchParams.get('id'), revision:url.searchParams.get('revision'),
          index:Number(url.searchParams.get('index') ?? NaN), language:url.searchParams.get('language') },req.iterator({ destroyOnReturn:false })));
      } else if (project && req.method === 'PUT' && route === '/api/asset-notes') {
        const {id,value,revision,projectRevision} = await body(req);
        return json(res,200,await project.setNotes(id,value,revision,projectRevision));
      } else if (project && req.method === 'POST' && route === '/api/export') {
        const { revision,name } = await body(req);
        return json(res,200,await project.export(revision,{ name, parent:exportDirectory }));
      }
      throw new Diagnostic('NOT_FOUND', 'No such workspace operation.', 404);
    } catch (error) {
      if (res.destroyed || res.headersSent) return;
      const { code, message, status } = diagnostic(error);
      json(res, status, { error: { code, message, path, ...(error.report && { report: error.report }) } });
    }
  });
  try {
    await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(listen, resolve);
    });
  } catch (e) {
    await project?.close();
    throw new Diagnostic('LISTEN_FAILED', `Cannot listen on ${listen.host} port ${listen.port} (${e.code}).`);
  }
  endpoint = endpoints(listen.host, server.address());
  return {
    binding: endpoint.binding,
    url: `${endpoint.origin}/#${token}`,
    close: async () => {
      const stopped = new Promise((resolve,reject) => server.close(e => e ? reject(e) : resolve()));
      server.closeAllConnections();
      await stopped; await project?.close();
    }
  };
}
