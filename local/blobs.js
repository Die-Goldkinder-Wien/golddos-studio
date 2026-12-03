import fs from 'node:fs/promises';
import { createReadStream, openAsBlob } from 'node:fs';
import { createHash, randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { Diagnostic } from './diagnostics.js';

export const MEDIA_LIMIT = 256 * 1024 ** 2;
const limit = () => new Diagnostic('SNAPSHOT_LIMIT', 'Snapshot storage limit reached; choose a smaller file or restart Studio.', 413);

// Immutable files, shared by hash across revisions. No complete artwork is kept
// in JavaScript memory. Draft/failed-operation blobs are swept by the serial caller.
export async function blobStore() {
  const dir = await fs.mkdtemp(join(tmpdir(), 'golddos-blobs-'));
  const objects = new Map(), kept = new Set();
  let retained = 0;
  async function put(chunks, max = MEDIA_LIMIT) {
    const temp = join(dir, randomUUID()), handle = await fs.open(temp, 'wx', 0o600);
    const hash = createHash('sha256'); let size = 0;
    try {
      try {
        for await (const chunk of chunks) {
          size += chunk.length;
          if (size > max) throw limit();
          hash.update(chunk); await handle.writeFile(chunk);
        }
      } finally { await handle.close(); }
      const id = hash.digest('hex');
      if (!objects.has(id)) {
        if (retained + size > 2 * 1024 ** 3 || objects.size >= 32768) throw limit();
        const path = join(dir, id);
        await fs.rename(temp, path);
        const entry = { hash: id, path, size };
        objects.set(id, entry); retained += size;
      }
      return objects.get(id);
    } finally { await fs.rm(temp, { force: true }); }
  }
  return { put,
    has(f) { return f && objects.has(f.hash); },
    retain(files) { for (const f of files.values()) kept.add(f.hash); },
    async sweep() {
      for (const [id, f] of objects) if (!kept.has(id)) {
        await fs.unlink(f.path); objects.delete(id); retained -= f.size;
      }
    },
    close: () => fs.rm(dir, { recursive: true, force: true })
  };
}
export const stream = f => createReadStream(f.path);
export function fetchFiles(files) {
  return async url => {
    const f = files.get(url.pathname.slice(1));
    if (!f) return new Response(null, { status: 404 });
    // Engine's public fetcher reads text() or blob(); file-backed blobs make
    // validation of many large images possible without eagerly loading them.
    return { ok: true, status: 200, text: async () => (await openAsBlob(f.path)).text(), blob: () => openAsBlob(f.path) };
  };
}
