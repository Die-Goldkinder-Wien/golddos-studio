import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openWorkspace } from '../local/workspace.js';

export async function fixture(t) {
  const tmp = await mkdtemp(join(tmpdir(), 'golddos-test-'));
  const root = join(tmp, 'Ordinary Content');
  await mkdir(join(root, 'notes'), { recursive: true });
  const path = 'notes/scene draft.txt';
  const file = join(root, path);
  await writeFile(file, 'original\n');
  const workspace = await openWorkspace(root);
  t.after(async () => { await workspace.close(); await rm(tmp, { recursive: true, force: true }); });
  return { workspace, root, tmp, path, file };
}
