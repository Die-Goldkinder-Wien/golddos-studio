import test from 'node:test';
import assert from 'node:assert/strict';
import fs, { readFile, writeFile, chmod, rename } from 'node:fs/promises';
import { join } from 'node:path';
import { conformance } from './fixture.mjs';

test('immutable publication includes non-selected locale and media variants, excludes editorial files', async t => {
  const { root, api, resource, origin } = await conformance(t);
  const file = name => join(root, name);
  const m = JSON.parse(await readFile(file('manifest.json')));
  m.locales.files.fr = 'locales/fr.json';
  await writeFile(file('manifest.json'), JSON.stringify(m));
  await writeFile(file('locales/fr.json'), '{}');
  const registry = JSON.parse(await readFile(file(m.assetRegistry)));
  registry['asset:switch'].variants.push({ language: 'fr', path: 'assets/fr.png' });
  const media = Buffer.from([0x89,0x50,0x4e,0x47,0,255]); // inactive variant, preserved byte-for-byte
  await writeFile(file('assets/fr.png'), media);
  await writeFile(file(m.assetRegistry), JSON.stringify(registry));
  await writeFile(file('notes.txt'), 'editorial');
  const { data: p } = await api('project');
  assert.equal(p.report.status, 'passed'); assert.equal(p.contexts.length, 2);
  assert.equal((await (await resource(p.savedRevision, 'manifest.json')).json()).revision, p.savedRevision);
  assert.equal(await (await resource(p.savedRevision, 'locales/fr.json')).text(), '{}');
  assert.deepEqual(Buffer.from(await (await resource(p.savedRevision, 'assets/fr.png')).arrayBuffer()), media);
  assert.equal((await resource(p.savedRevision, 'notes.txt')).status, 404);
  const editorial = await api('validate', 'notes.txt', { text: '{' }, 'POST');
  assert.equal(editorial.data.diagnostics[0].code, 'NOT_REGISTERED');
  assert.equal((await fetch(`${origin}/dev/published/${p.savedRevision}/manifest.json`)).status, 403);
  const scene = 'scenes/a.json', { data: base } = await api('document', scene);
  const doc = JSON.parse(base.text); doc.objects[0].x += 10;
  const value = { revision: base.revision, text: JSON.stringify(doc) };
  const draft = await api('validate', scene, value, 'POST');
  assert.equal(draft.data.status, 'passed');
  assert.equal((await resource(draft.data.revision, scene)).status, 404);
  const { data: saved } = await api('document', scene, value);
  assert.equal(saved.project.savedRevision, draft.data.revision);
  assert.equal(await (await resource(p.savedRevision, scene)).text(), base.text);
  assert.deepEqual(await (await resource(saved.project.savedRevision, scene)).json(), doc);
  assert.deepEqual(JSON.parse(await readFile(file('manifest.json'))), m);
});

test('official diagnostics locate invalid JSON, duplicate keys, broken links and incompatible requirements', async t => {
  const { root, api } = await conformance(t);
  const scene = 'scenes/a.json', { data: base } = await api('document', scene);
  const { data: original } = await api('project');
  for (const [text, code, pointer] of [
    ['{', 'LOAD.INVALID', ''],
    [base.text.replace('"kind":', '"kind":"scene","kind":'), 'JSON.DUPLICATE_KEY', ''],
    [base.text.replace('location:shared','location:missing'), 'REF.MISSING', '/location'],
    [base.text.replace('"x": 600','"x": false'), 'SCHEMA.INVALID', '/objects/0/x']
  ]) {
    const result = await api('document', scene, { revision: base.revision, text });
    assert.equal(result.status, 422);
    const d = result.data.error.report.diagnostics[0];
    assert.deepEqual([d.code, d.file, d.pointer], [code, scene, pointer]);
  }
  assert.deepEqual((await api('document', scene)).data, base);
  assert.equal((await api('project')).data.savedRevision, original.savedRevision);
  const manifest = JSON.parse(await readFile(join(root, 'manifest.json')));
  for (const [m, code] of [
    [{ ...manifest, schemaSet: 'unreleased' }, 'COMPAT.SCHEMA'],
    [{ ...manifest, requires: { ...manifest.requires, capabilities: { 'other:cap': 1 } } }, 'COMPAT.CAPABILITY']
  ]) {
    await writeFile(join(root, 'manifest.json'), JSON.stringify(m));
    const { data } = await api('project');
    assert.equal(data.readOnly, true);
    assert.equal(data.report.diagnostics[0].code, code);
    assert.equal((await api('document', scene, { revision: base.revision, text: base.text })).status, 422);
  }
});

test('external conflict and failed write keep draft revisions unpublished and old snapshot playable', async t => {
  const { root, api, resource } = await conformance(t);
  const scene = 'scenes/a.json', file = join(root, scene);
  const { data: p } = await api('project');
  const { data: base } = await api('document', scene);
  const text = base.text.replace('"x": 600', '"x": 280');
  const candidate = (await api('validate', scene, { text }, 'POST')).data.revision;
  await writeFile(file, `${base.text}\n`);
  assert.equal((await api('document', scene, { text, revision: base.revision })).status, 409);
  const disk = (await api('document', scene)).data;
  if (process.getuid() !== 0) {
    await chmod(file, 0o400);
    assert.equal((await api('document', scene, { text, revision: disk.revision })).status, 403);
    await chmod(file, 0o600);
  }
  assert.equal(await readFile(file, 'utf8'), disk.text);
  assert.equal((await resource(candidate, scene)).status, 404);
  assert.equal(await (await resource(p.savedRevision, scene)).text(), base.text);
  assert.equal((await api('document', scene, { text, revision: disk.revision })).status, 200);
});

test('a dependency changed during staging cancels the entire publication; loss of manifest never downgrades the save gate', async t => {
  const { root, api, resource } = await conformance(t);
  const { data: p } = await api('project');
  const path = 'scenes/a.json', { data: base } = await api('document', path);
  const value = { revision: base.revision, text: base.text.replace('"x": 600','"x": 280') };
  const open = fs.open;
  t.mock.method(fs, 'open', async (...args) => {
    if (args[1] === 'wx' && String(args[0]).endsWith('.tmp')) await writeFile(join(root, 'locales/de.json'), '{}');
    return open(...args);
  });
  assert.equal((await api('document', path, value)).status, 409);
  assert.equal(await readFile(join(root, path), 'utf8'), base.text);
  assert.equal(await (await resource(p.savedRevision, path)).text(), base.text);
  await rename(join(root, 'manifest.json'), join(root, 'manifest.removed'));
  const res = await api('document', path, value);
  assert.equal(res.data.error.report.diagnostics[0].code, 'MANIFEST_MISSING');
  assert.equal(await readFile(join(root, path), 'utf8'), base.text);
});
