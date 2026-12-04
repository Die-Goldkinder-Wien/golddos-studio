import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:net';
import { request } from 'node:http';
import { hostname } from 'node:os';
import { once } from 'node:events';
import { createInterface } from 'node:readline';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { fixture } from '../test-support/fixture.js';
import { endpoints, listenOptions } from '../local/network.js';
import { serve } from '../local/http.js';

test('listen configuration accepts IPs and hostnames, rejects malformed settings rather than broadening the bind', () => {
  assert.deepEqual(listenOptions(), { host: '127.0.0.1', port: 0 });
  for (const host of ['192.168.1.20','0.0.0.0','studio.lan','::1']) {
    assert.deepEqual(listenOptions({ host, port: '3000' }), { host, port: 3000 });
  }
  for (const host of ['', ' ', '*', 'http://studio', 'studio:3000', '999.1.2.3', 'studio/path']) {
    assert.throws(() => listenOptions({ host }), { code: 'INVALID_HOST' });
  }
  for (const port of ['', ' ', '-1', '65536', '3000abc', '1.5', '0x50']) {
    assert.throws(() => listenOptions({ port }), { code: 'INVALID_PORT' });
  }
});

test('host policy recognises configured names and canonical HTTP authorities', () => {
  const host = endpoints('studio.lan', { address: '192.168.1.20', family: 'IPv4', port: 80 });
  assert.equal(host.requestOrigin('STUDIO.LAN'), 'http://studio.lan');
  assert.equal(host.requestOrigin('192.168.1.20:80'), 'http://192.168.1.20');
  assert.equal(host.requestOrigin('studio.lan:81'), undefined);
  assert.equal(host.requestOrigin('studio.lan.other.invalid'), undefined);
  const v6 = endpoints('::1', { address: '::1', family: 'IPv6', port: 3000 });
  assert.equal(v6.origin, 'http://[::1]:3000');
  assert.equal(v6.requestOrigin('[::1]:3000'), v6.origin);
});

test('default server binds exclusively to loopback; a requested busy port fails without fallback', async t => {
  const { workspace } = await fixture(t);
  const server = await serve(workspace);
  t.after(server.close);
  const { hostname, port } = new URL(server.url);
  assert.equal(hostname, '127.0.0.1');
  assert.ok(Number(port) > 0);
  assert.equal(server.binding, `127.0.0.1:${port}`);
  await assert.rejects(serve(workspace, undefined, { port }), { code: 'LISTEN_FAILED', message: /EADDRINUSE/ });
});

// Connect over loopback while sending a particular HTTP authority, independent
// of the test machine's DNS. Never log the per-launch grant.
function save(port, host, origin, authorization, doc) {
  return new Promise((resolve,reject) => {
    const req = request({ hostname: '127.0.0.1', port, path: `/api/document?${new URLSearchParams({ path: doc.path })}`,
      method:'PUT', headers:{ host, origin, authorization, 'content-type':'application/json' } }, res => {
      res.resume(); res.on('end', () => resolve(res.statusCode));
    });
    req.on('error', reject); req.end(JSON.stringify(doc));
  });
}

test('CLI binds the requested wildcard and port; hostname writes require the matching origin and a current base', { timeout: 10000 }, async t => {
  const { root, workspace, path } = await fixture(t);
  const probe = createServer();
  probe.listen(0, '0.0.0.0'); await once(probe, 'listening');
  const { port } = probe.address();
  await new Promise(resolve => probe.close(resolve));
  const env = { ...process.env, GOLDDOS_HOST:'0.0.0.0', GOLDDOS_PORT:String(port) };
  delete env.GOLDDOS_ENGINE;
  const child = spawn(process.execPath, [fileURLToPath(new URL('../local/start.js', import.meta.url)), root], { env, stdio:['ignore','pipe','inherit'] });
  const closed = once(child, 'close');
  t.after(async () => { child.kill(); await closed; });
  let binding, link;
  for await (const line of createInterface({ input:child.stdout })) {
    if (line.startsWith('Listening on ')) binding = line;
    if (line.startsWith('http://')) { link = new URL(line); break; }
  }
  assert.equal(binding, `Listening on 0.0.0.0:${port}`);
  assert.ok(link && link.hostname !== '0.0.0.0' && Number(link.port) === port);
  const authorization = `Bearer ${link.hash.slice(1)}`;
  const project = await fetch(new URL('/api/project', link), { headers:{ authorization } });
  assert.equal(project.status, 200);
  const base = await workspace.read(path), doc = { ...base, text:'LAN edit' };
  const authority = `${hostname()}:${port}`;
  assert.equal(await save(port, authority, 'http://other.invalid', authorization, doc), 403);
  assert.equal(await save(port, `other.invalid:${port}`, `http://other.invalid:${port}`, authorization, doc), 403);
  assert.equal(await save(port, authority, `http://${authority}`, authorization, doc), 200);
  assert.equal(await save(port, authority, `http://${authority}`, authorization, doc), 409);
  assert.equal((await workspace.read(path)).text, 'LAN edit');
});
