import test from 'node:test';
import assert from 'node:assert/strict';
import { Draft } from '../app/draft.js';

const disk = text => ({ path: 'chapter.txt', revision: `rev:${text}`, text });

test('clean drafts follow external changes; dirty drafts retain base, disk and user edits', () => {
  const draft = new Draft(disk('first'));
  draft.observe(disk('second'));
  assert.equal(draft.dirty, false);
  assert.equal(draft.text, 'second');
  draft.text = 'my edit';
  draft.observe(disk('external'));
  assert.deepEqual(draft.base, disk('second'));
  assert.deepEqual(draft.external, disk('external'));
  assert.equal(draft.text, 'my edit');
  draft.acceptDiskBase();
  assert.equal(draft.external, null);
  assert.deepEqual(draft.base, disk('external'));
  assert.equal(draft.text, 'my edit');
  assert.ok(draft.dirty);
  draft.observe(disk('newer'));
  assert.deepEqual(draft.external, disk('newer'));
});
