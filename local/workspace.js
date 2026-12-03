import fs from 'node:fs/promises';
import { constants as F } from 'node:fs';
import { basename, resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { Diagnostic } from './diagnostics.js';
import { MAX_BYTES, decode, encode, revision, tooLarge } from './text.js';

const conflict = () => new Diagnostic('CONFLICT', 'File changed on disk. Compare or reload before saving.', 409);
const validName = name => !!name && !name.startsWith('.') && !/[\\/:\x00-\x1f\x7f]/u.test(name);
const dirFlags = F.O_RDONLY | F.O_DIRECTORY | F.O_NOFOLLOW;
const fdRoot = process.platform === 'linux' ? '/proc/self/fd' : '/dev/fd';
const at = (dir, name) => `${fdRoot}/${dir.fd}/${name}`;

function parts(path, allowRoot = false) {
  if (allowRoot && path === '') return [];
  if (typeof path !== 'string' || path.length > 4096 || !path.split('/').every(validName)) {
    throw new Diagnostic('UNSAFE_PATH', 'Expected a relative, non-hidden project path.', 403);
  }
  return path.split('/');
}

// Pin each parent before looking up its child. A path check followed by reopening
// the original absolute path would allow a replaced directory to redirect the write.
async function inDirectory(root, names, operation) {
  let dir = root;
  try {
    for (const name of names) {
      const next = await fs.open(at(dir, name), dirFlags);
      if (dir !== root) await dir.close();
      dir = next;
    }
    return await operation(dir);
  } finally {
    if (dir !== root) await dir.close();
  }
}

async function regular(dir, name, writing, limit, consume) {
  const flags = (writing ? F.O_RDWR : F.O_RDONLY) | F.O_NOFOLLOW | F.O_NONBLOCK;
  const path = at(dir, name);
  // Reject devices/FIFOs before open; check the opened object as well.
  if (!(await fs.lstat(path)).isFile()) throw new Diagnostic('NOT_FILE', 'Only regular project files can be edited.', 403);
  const file = await fs.open(path, flags);
  try {
    const stat = await file.stat({ bigint: true });
    if (!stat.isFile() || stat.nlink !== 1n) throw new Diagnostic('NOT_FILE', 'Linked and special files cannot be edited.', 403);
    if (stat.size > limit) {
      if (limit === MAX_BYTES) throw tooLarge();
      throw new Diagnostic('RESOURCE_LIMIT', 'Resource exceeds the development snapshot limit.', 413);
    }
    const value = await consume(file, stat);
    const end = await file.stat({ bigint: true });
    if (end.ctimeNs !== stat.ctimeNs || end.size !== stat.size) throw conflict();
    return value;
  } finally { await file.close(); }
}

async function snapshot(dir, name, writing = false, limit = MAX_BYTES) {
  return regular(dir, name, writing, limit, async (file, stat) => {
    const bytes = Buffer.alloc(Number(stat.size));
    let offset = 0;
    while (offset < bytes.length) {
      const { bytesRead } = await file.read(bytes, offset, bytes.length - offset, offset);
      if (!bytesRead) throw conflict();
      offset += bytesRead;
    }
    return { bytes, stat, revision: revision(bytes) };
  });
}

const notes = '.golddos-asset-notes.json';
const stamp = s => `${s.dev}:${s.ino}:${s.size}:${s.ctimeNs}`;
async function createFile(dir, name, source, beforeInstall) {
  const temp = at(dir, `.golddos-${randomUUID()}.tmp`);
  const fd = await fs.open(temp, 'wx', 0o600);
  try {
    try { await fd.writeFile(source); await fd.sync(); } finally { await fd.close(); }
    if (beforeInstall) await beforeInstall();
    await fs.link(temp, at(dir, name)); // exclusive install; never truncate even on collisions
  } finally { await fs.unlink(temp); }
  await dir.sync();
}

export async function openWorkspace(directory) {
  const absolute = await fs.realpath(resolve(directory));
  const root = await fs.open(absolute, dirFlags);
  try {
    const dir = await root.stat();
    const pinned = await fs.stat(at(root, '.'));
    if (!F.O_DIRECTORY || !F.O_NOFOLLOW || dir.dev !== pinned.dev || dir.ino !== pinned.ino) throw new Error();
  } catch {
    await root.close();
    throw new Diagnostic('UNSUPPORTED_FS', 'A host with descriptor-relative directory access is required.');
  }

  async function save(path, expected, text, beforeReplace, internal = false) {
    const names = internal && path === notes ? [notes] : parts(path), name = names.pop();
    if (typeof expected !== 'string' || !/^[a-f0-9]{64}$/.test(expected)) {
      throw new Diagnostic('BASE_REQUIRED', 'Save requires the revision originally read.');
    }
    try {
      return await inDirectory(root, names, async dir => {
        const base = await snapshot(dir, name, true);
        if (base.revision !== expected) throw conflict();
        const bytes = encode(text, decode(base.bytes));
        const temp = at(dir, `.golddos-${randomUUID()}.tmp`);
        const staged = await fs.open(temp, 'wx', 0o600);
        let replaced = false;
        try {
          try {
            await staged.writeFile(bytes);
            const owner = await staged.stat({ bigint: true });
            if (owner.uid !== base.stat.uid || owner.gid !== base.stat.gid) {
              await staged.chown(Number(base.stat.uid), Number(base.stat.gid));
            }
            await staged.chmod(Number(base.stat.mode & 0o777n));
            await staged.sync();
          } finally { await staged.close(); }
          // A pinned directory may have been moved since staging. Confirm that
          // the project-relative path still names that same directory.
          await inDirectory(root, names, async live => {
            const [a, b] = await Promise.all([dir.stat({ bigint: true }), live.stat({ bigint: true })]);
            if (a.ino !== b.ino || a.dev !== b.dev) throw conflict();
            if (beforeReplace) await beforeReplace();
            const current = await snapshot(live, name, true);
            if (current.revision !== expected || current.stat.ino !== base.stat.ino || current.stat.ctimeNs !== base.stat.ctimeNs) throw conflict();
            await fs.rename(temp, at(live, name));
            replaced = true;
          });
          const result = { path, revision: revision(bytes), text };
          try { await dir.sync(); }
          catch { result.warning = 'Replacement succeeded, but filesystem durability could not be confirmed.'; }
          return result;
        } finally {
          if (!replaced) await fs.unlink(temp);
        }
      });
    } catch (error) {
      if (error.code === 'ENOENT') throw conflict(); // Never recreate a deleted source.
      throw error;
    }
  }

  let pending = Promise.resolve();
  return {
    name: basename(absolute),
    rootPath: () => fs.realpath(at(root, '.')),
    streamFile(path, limit, consume) {
      const names = parts(path), name = names.pop();
      return inDirectory(root, names, dir => regular(dir, name, false, limit,
        (fd, stat) => consume(fd, stamp(stat))));
    },
    createMedia(path, source) {
      const names = parts(path), name = names.pop();
      return inDirectory(root, names, dir => createFile(dir, name, source, () => inDirectory(root,names,async live => {
        const [a,b] = await Promise.all([dir.stat({bigint:true}),live.stat({bigint:true})]);
        if (a.ino !== b.ino || a.dev !== b.dev) throw conflict();
      }))).finally(() => source.destroy?.());
    },
    async notes() {
      try {
        const s = await snapshot(root, notes);
        try {
          const data = JSON.parse(decode(s.bytes).text);
          if (!data || typeof data !== 'object' || Array.isArray(data) ||
              Object.values(data).some(v => !v || typeof v !== 'object' || Array.isArray(v))) throw Error();
          return { revision: s.revision, data };
        } catch { throw new Diagnostic('NOTES_INVALID', `Repair ${notes}; existing review notes were preserved.`,422); }
      } catch (e) { if (e.code === 'ENOENT') return { revision: null, data: {} }; throw e; }
    },
    async writeNotes(expected, data) {
      const text = JSON.stringify(data, null, 2) + '\n';
      if (expected !== null) return save(notes, expected, text, undefined, true);
      const bytes = encode(text, { eol: '\n' });
      try { await createFile(root, notes, bytes); }
      catch (e) { if (e.code === 'EEXIST') throw conflict(); throw e; }
    },
    async list(path = '') {
      return inDirectory(root, parts(path, true), async dir => {
        const entries = await fs.readdir(at(dir, '.'), { withFileTypes: true });
        return entries.filter(e => validName(e.name) && (e.isFile() || e.isDirectory()))
          .map(e => ({ name: e.name, kind: e.isDirectory() ? 'directory' : 'file' }))
          .sort((a, b) => a.kind.localeCompare(b.kind) || a.name.localeCompare(b.name));
      });
    },
    async read(path) {
      const names = parts(path), name = names.pop();
      const data = await inDirectory(root, names, dir => snapshot(dir, name));
      return { path, revision: data.revision, text: decode(data.bytes).text };
    },
    async bytes(path, limit = MAX_BYTES) {
      const names = parts(path), name = names.pop();
      return (await inDirectory(root, names, dir => snapshot(dir, name, false, limit))).bytes;
    },
    save(path, expected, text, beforeReplace) {
      // Separate tabs must never both commit against the same obsolete base.
      const result = pending.then(() => save(path, expected, text, beforeReplace));
      pending = result.catch(() => {});
      return result;
    },
    async close() { await pending; await root.close(); }
  };
}
