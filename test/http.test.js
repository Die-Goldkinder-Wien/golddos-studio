import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fixture } from '../test-support/fixture.js';
import { serve } from '../local/http.js';

async function setup(t) {
  const files = await fixture(t);
  const server = await serve(files.workspace);
  t.after(server.close);
  const { origin, hash } = new URL(server.url);
  const auth = { authorization: `Bearer ${hash.slice(1)}` };
  const url = `${origin}/api/document?${new URLSearchParams({ path: files.path })}`;
  const put = data => fetch(url, { method: 'PUT', headers: { ...auth, origin, 'content-type': 'application/json' }, body: JSON.stringify(data) });
  return { ...files, auth, url, origin, put };
}

test('HTTP editor can open, save and report subsequent stale writes with file context', async t => {
  const { auth, url, file, path, put } = await setup(t);
  const base = await (await fetch(url, { headers: auth })).json();
  assert.equal(base.text, 'original\n');
  const saved = await put({ revision: base.revision, text: 'edited\n' });
  assert.equal(saved.status, 200);
  const { revision } = await saved.json();
  await writeFile(file, 'external\n');
  const conflict = await put({ revision, text: 'next edit' });
  assert.equal(conflict.status, 409);
  const { error } = await conflict.json();
  assert.equal(error.code, 'CONFLICT');
  assert.equal(error.path, path);
  assert.equal(await readFile(file, 'utf8'), 'external\n');
});

test('API access needs the launch grant, writes need same origin, content is never served as app code', async t => {
  const { origin, url, auth, file } = await setup(t);
  assert.equal((await fetch(url)).status, 403);
  assert.equal((await fetch(url, { headers: { ...auth, origin: 'https://other.invalid' } })).status, 403);
  for (const supplied of [{}, { origin: 'null' }, { origin: 'https://other.invalid' }]) {
    const r = await fetch(url, { method: 'PUT', headers: { ...auth, ...supplied }, body: '{}' });
    assert.equal((await r.json()).error.code, 'ORIGIN_DENIED');
  }
  const malformed = await fetch(url, { method: 'PUT', headers: { ...auth, origin, 'content-type': 'application/json' }, body: '[' });
  assert.equal((await malformed.json()).error.code, 'BAD_REQUEST');
  assert.equal((await fetch(`${origin}/notes/scene%20draft.txt`)).status, 404);
  assert.equal(await readFile(file, 'utf8'), 'original\n');
});

test('a project with a manifest and no selected Engine is inspection-only', async t => {
  const { root, origin, url, auth, put } = await setup(t);
  await writeFile(join(root, 'manifest.json'), '{}');
  const info = await (await fetch(`${origin}/api/project`, { headers: auth })).json();
  assert.equal(info.mode, 'missing-engine');
  const base = await (await fetch(url, { headers: auth })).json();
  const denied = await put({ revision: base.revision, text: 'edit' });
  assert.equal((await denied.json()).error.code, 'ENGINE_REQUIRED');
  assert.deepEqual(await (await fetch(url, { headers: auth })).json(), base);
});
