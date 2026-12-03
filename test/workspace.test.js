import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fixture } from '../test-support/fixture.js';
import { Draft } from '../app/draft.js';
import { openWorkspace } from '../local/workspace.js';

test('opening an ordinary directory requires no manifest or Git and changes no files', async t => {
  const { workspace, root, file } = await fixture(t);
  assert.equal(workspace.name, 'Ordinary Content');
  assert.deepEqual(await workspace.list(), [{ name: 'notes', kind: 'directory' }]);
  assert.deepEqual(await workspace.list('notes'), [{ name: 'scene draft.txt', kind: 'file' }]);
  assert.deepEqual(await fs.readdir(root), ['notes']);
  await assert.rejects(openWorkspace(file), { code: 'ENOTDIR' });
  await assert.rejects(openWorkspace(join(root, 'unknown')), { code: 'ENOENT' });
});

test('editing is a draft; explicit save preserves encoding, line endings, mode and other files', async t => {
  const { workspace, file, path, root } = await fixture(t);
  await fs.writeFile(file, '\uFEFFfirst\r\nsecond\r\n');
  await fs.chmod(file, 0o640);
  const sibling = join(root, 'other.txt');
  await fs.writeFile(sibling, 'untouched');
  const draft = new Draft(await workspace.read(path));
  assert.equal(draft.text, 'first\nsecond\n');
  draft.text = 'Höhle\nsecond\n';
  assert.equal(draft.dirty, true);
  assert.equal(await fs.readFile(file, 'utf8'), '\uFEFFfirst\r\nsecond\r\n');
  const saved = await workspace.save(path, draft.base.revision, draft.text);
  assert.equal(await fs.readFile(file, 'utf8'), '\uFEFFHöhle\r\nsecond\r\n');
  assert.equal((await fs.stat(file)).mode & 0o777, 0o640);
  assert.deepEqual(saved, await workspace.read(path));
  assert.notEqual(saved.revision, draft.base.revision);
  assert.equal(await fs.readFile(sibling, 'utf8'), 'untouched');
});

test('same-length external edit conflicts, even with restored mtime; deletion is not recreated', async t => {
  const { workspace, file, path } = await fixture(t);
  const base = await workspace.read(path);
  const before = await fs.stat(file);
  await fs.writeFile(file, 'external\n');
  await fs.utimes(file, before.atime, before.mtime);
  await assert.rejects(workspace.save(path, base.revision, 'draft\n'), { code: 'CONFLICT' });
  assert.equal(await fs.readFile(file, 'utf8'), 'external\n');
  await fs.unlink(file);
  await assert.rejects(workspace.save(path, base.revision, 'draft\n'), { code: 'CONFLICT' });
  await assert.rejects(fs.stat(file), { code: 'ENOENT' });
});

test('an edit arriving during staging is detected by the final revision check', async t => {
  const { workspace, file, path } = await fixture(t);
  const base = await workspace.read(path);
  const open = fs.open;
  t.mock.method(fs, 'open', async (...args) => {
    if (args[1] === 'wx') await fs.writeFile(file, 'changed during save');
    return open(...args);
  });
  await assert.rejects(workspace.save(path, base.revision, 'ours'), { code: 'CONFLICT' });
  assert.equal(await fs.readFile(file, 'utf8'), 'changed during save');
  assert.deepEqual(await fs.readdir(dirname(file)), ['scene draft.txt']);
});

test('two tabs starting from the same base cannot both overwrite it', async t => {
  const { workspace, path, file } = await fixture(t);
  const base = await workspace.read(path);
  const [first, second] = await Promise.allSettled([
    workspace.save(path, base.revision, 'first'), workspace.save(path, base.revision, 'second')
  ]);
  assert.equal(first.status, 'fulfilled');
  assert.equal(second.reason.code, 'CONFLICT');
  assert.equal(await fs.readFile(file, 'utf8'), 'first');
});

test('moving a parent directory during staging cannot redirect a successful save', async t => {
  const { workspace, root, tmp, path, file } = await fixture(t);
  const base = await workspace.read(path);
  const moved = join(tmp, 'moved');
  const open = fs.open;
  t.mock.method(fs, 'open', async (...args) => {
    if (args[1] === 'wx') {
      await fs.rename(dirname(file), moved);
      await fs.mkdir(dirname(file));
      await fs.writeFile(join(root, path), 'replacement folder');
    }
    return open(...args);
  });
  await assert.rejects(workspace.save(path, base.revision, 'draft'), { code: 'CONFLICT' });
  assert.equal(await fs.readFile(file, 'utf8'), 'replacement folder');
  assert.equal(await fs.readFile(join(moved, 'scene draft.txt'), 'utf8'), 'original\n');
  assert.deepEqual(await fs.readdir(moved), ['scene draft.txt']);
});

test('relative scope excludes traversal, hidden metadata, symbolic and hard links', async t => {
  const { workspace, path, root, tmp } = await fixture(t);
  const outside = join(tmp, 'outside.txt');
  await fs.writeFile(outside, 'outside');
  await fs.symlink(tmp, join(root, 'linked-dir'));
  await fs.symlink(outside, join(root, 'linked-file'));
  await fs.link(outside, join(root, 'alias'));
  await fs.writeFile(join(root, '.private'), 'private');
  const { revision } = await workspace.read(path);
  for (const unsafe of ['../outside.txt', '/outside.txt', 'C:\\outside', '.private', 'notes//x', 'linked-dir/outside.txt', 'linked-file', 'alias']) {
    await assert.rejects(workspace.read(unsafe));
    await assert.rejects(workspace.save(unsafe, revision, 'draft'));
  }
  await assert.rejects(workspace.list('linked-dir'));
  assert.ok(!(await workspace.list()).some(e => ['.private', 'linked-file', 'linked-dir'].includes(e.name)));
  assert.equal(await fs.readFile(outside, 'utf8'), 'outside');
});

test('failed staging/replace leaves the original intact, removes temporary files and permits retry', async t => {
  const { workspace, file, path } = await fixture(t);
  const base = await workspace.read(path);
  const failure = t.mock.method(fs, 'rename', () => { throw Object.assign(new Error(), { code: 'ENOSPC' }); });
  await assert.rejects(workspace.save(path, base.revision, 'ours'), { code: 'ENOSPC' });
  assert.deepEqual(await workspace.read(path), base);
  assert.deepEqual(await fs.readdir(dirname(file)), ['scene draft.txt']);
  failure.mock.restore();
  await workspace.save(path, base.revision, 'ours');
  assert.equal(await fs.readFile(file, 'utf8'), 'ours');
});

test('read-only source is not replaced using directory write permissions', { skip: process.getuid?.() === 0 && 'root bypasses Unix mode bits' }, async t => {
  const { workspace, path, file } = await fixture(t);
  const base = await workspace.read(path);
  await fs.chmod(file, 0o400);
  await assert.rejects(workspace.save(path, base.revision, 'ours'), { code: 'EACCES' });
  assert.deepEqual(await workspace.read(path), base);
});

test('unsupported text and oversize inputs are rejected without rewriting source', async t => {
  const { workspace, path, file } = await fixture(t);
  const base = await workspace.read(path);
  await assert.rejects(workspace.save(path, '', 'data'), { code: 'BASE_REQUIRED' });
  await assert.rejects(workspace.save(path, base.revision, 'x'.repeat(1024 * 1024 + 1)), { code: 'TOO_LARGE' });
  await assert.rejects(workspace.save(path, base.revision, '\ud800'), { code: 'UNSUPPORTED_TEXT' });
  assert.deepEqual(await workspace.read(path), base);
  for (const bytes of [Buffer.from([0xff]), Buffer.from([0]), Buffer.from('mixed\r\nnewlines\n')]) {
    await fs.writeFile(file, bytes);
    await assert.rejects(workspace.read(path), { code: 'UNSUPPORTED_TEXT' });
    assert.deepEqual(await fs.readFile(file), bytes);
  }
});
