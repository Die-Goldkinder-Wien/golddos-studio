import fs from 'node:fs/promises';
import { constants as F, createReadStream } from 'node:fs';
import { createHash } from 'node:crypto';
import { basename, dirname, join, relative, sep } from 'node:path';
import { Diagnostic } from './diagnostics.js';
import { inspectImage } from './images.js';
import { fetchFiles } from './blobs.js';

export async function exportPackage(workspace, engine, fixed, revision, { parent, name } = {}) {
  if (!parent || !/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,79}$/.test(name ?? '')) {
    throw new Diagnostic('EXPORT_DESTINATION', 'Grant an export directory at launch and select a new release folder name.');
  }
  const root = await workspace.rootPath(), target = await fs.realpath(parent), rel = relative(root,target);
  if (!(rel === '..' || rel.startsWith(`..${sep}`))) throw new Diagnostic('EXPORT_SOURCE', 'Export destination must be outside the editable project.');
  const { files, manifest, registry, contracts } = fixed;
  const validate = async input => {
    for (const language of Object.keys(manifest.locales.files)) {
      const report = await engine.validatePackage('http://export.invalid/', {
        mode: 'production', contracts, expectedRevision: revision, language, fetcher: fetchFiles(input)
      });
      if (report.status !== 'passed') throw Object.assign(new Diagnostic('EXPORT_INVALID', report.diagnostics[0].message, 422), { report });
    }
  };
  await validate(files);
  const checked = new Set();
  for (const [id,asset] of Object.entries(registry)) for (const v of asset.variants) {
    const f = files.get(v.path);
    if (!f) throw new Diagnostic('EXPORT_MISSING', `Missing declared variant: ${id} → ${v.path}.`,422);
    if (!checked.has(f.hash)) {
      try { await inspectImage(f); } catch (e) { throw new Diagnostic('EXPORT_IMAGE', `${id} (${v.path}): ${e.message}`,422); }
      checked.add(f.hash);
    }
  }
  // An exclusive reservation never substitutes an existing release. Only the
  // verified content/ directory is published, by same-filesystem rename.
  const parentFd = await fs.open(target, F.O_DIRECTORY | F.O_NOFOLLOW);
  const pinned = `/proc/self/fd/${parentFd.fd}`, release = join(pinned,name);
  let stage, releaseFd, committed = false;
  const stillReserved = async () => {
    if (!releaseFd) return false;
    const [a,b] = await Promise.all([releaseFd.stat({bigint:true}),fs.lstat(release,{bigint:true}).catch(()=>null)]);
    return b && a.dev === b.dev && a.ino === b.ino;
  };
  try {
    if (await fs.realpath(pinned) !== target) throw new Diagnostic('EXPORT_CONFLICT','Export directory moved; reselect it.',409);
    try { await fs.mkdir(release,{ mode:0o700 }); }
    catch (e) { if (e.code === 'EEXIST') throw new Diagnostic('EXPORT_EXISTS','Choose a new release folder; the existing destination was preserved.',409); throw e; }
    releaseFd = await fs.open(release,F.O_DIRECTORY|F.O_NOFOLLOW);
    const fixedRelease = `/proc/self/fd/${releaseFd.fd}`;
    if (await fs.realpath(fixedRelease) !== join(target,name)) throw new Diagnostic('EXPORT_CONFLICT','Release directory moved.',409);
    stage = await fs.mkdtemp(join(fixedRelease,'.preparing-'));
    const output = new Map(), portable = new Map();
    for (const [path, f] of files) {
      let prefix = '';
      for (const part of path.split('/')) {
        prefix += '/' + part;
        if (/[.]$/.test(part) || /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i.test(part) ||
            (portable.has(prefix.toLowerCase()) && portable.get(prefix.toLowerCase()) !== prefix)) {
          throw new Diagnostic('EXPORT_PATH', `Not a portable package path: ${path}`,422);
        }
        portable.set(prefix.toLowerCase(),prefix);
      }
      const dest = join(stage,path);
      await fs.mkdir(dirname(dest),{ recursive:true });
      await fs.copyFile(f.path,dest,F.COPYFILE_EXCL);
      const hash = createHash('sha256');
      for await (const chunk of createReadStream(dest)) hash.update(chunk);
      if (hash.digest('hex') !== f.hash) throw new Diagnostic('EXPORT_INTEGRITY', `Integrity check failed: ${path}`);
      output.set(path,{ ...f, path:dest });
    }
    await validate(output);
    if (!await stillReserved() || await fs.realpath(fixedRelease) !== join(target,name)) throw new Diagnostic('EXPORT_CONFLICT','Release directory changed during export.',409);
    const content = join(fixedRelease,'content');
    try { await fs.lstat(content); throw new Diagnostic('EXPORT_EXISTS','Output appeared during export.',409); }
    catch (e) { if (e.code !== 'ENOENT') throw e; }
    await fs.rename(stage,content); committed = true;
    return { destination: join(target,basename(release),'content'), revision, files: files.size, schemaSet: manifest.schemaSet };
  } finally {
    try {
      if (!committed && stage) await fs.rm(stage,{ recursive:true, force:true });
      if (!committed && await stillReserved()) await fs.rmdir(release).catch(e=>{ if (e.code !== 'ENOTEMPTY') throw e; });
    } finally { await releaseFd?.close(); await parentFd.close(); }
  }
}
