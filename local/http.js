import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { Diagnostic, diagnostic } from './diagnostics.js';
import { MAX_BYTES } from './text.js';

const assets = new Map([
  ['/', ['index.html', 'text/html']],
  ['/ui.js', ['ui.js', 'text/javascript']],
  ['/draft.js', ['draft.js', 'text/javascript']],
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

export async function serve(workspace) {
  const token = randomBytes(32).toString('base64url');
  const server = createServer(async (req, res) => {
    let path;
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'none'; script-src 'self'; style-src 'self'; img-src data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'");
    try {
      const host = `127.0.0.1:${server.address().port}`;
      const origin = `http://${host}`;
      if (req.headers.host !== host || (req.headers.origin && req.headers.origin !== origin) ||
          req.headers['sec-fetch-site'] === 'cross-site' || (req.method !== 'GET' && req.headers.origin !== origin)) {
        throw new Diagnostic('ORIGIN_DENIED', 'Use the local Studio origin.', 403);
      }
      const url = new URL(req.url, origin);
      if (url.origin !== origin) throw new Diagnostic('BAD_REQUEST', 'Expected a local URL.');
      const route = url.pathname;
      if (route.startsWith('/api/') && req.headers.authorization !== `Bearer ${token}`) {
        throw new Diagnostic('ACCESS_DENIED', 'Open the workspace link printed by the local service.', 403);
      }
      path = url.searchParams.get('path') ?? '';
      if (req.method === 'GET') {
        if (route === '/api/project') return json(res, 200, { name: workspace.name });
        if (route === '/api/files') return json(res, 200, await workspace.list(path));
        if (route === '/api/document') return json(res, 200, await workspace.read(path));
        if (assets.has(route)) {
          const [name, type] = assets.get(route);
          const bytes = await readFile(new URL(`../app/${name}`, import.meta.url));
          res.writeHead(200, { 'Content-Type': `${type}; charset=utf-8` });
          return res.end(bytes);
        }
      } else if (req.method === 'PUT' && route === '/api/document') {
        const { revision, text } = await body(req);
        return json(res, 200, await workspace.save(path, revision, text));
      }
      throw new Diagnostic('NOT_FOUND', 'No such workspace operation.', 404);
    } catch (error) {
      const { code, message, status } = diagnostic(error);
      json(res, status, { error: { code, message, path } });
    }
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  return {
    url: `http://127.0.0.1:${server.address().port}/#${token}`,
    close: () => new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()))
  };
}
