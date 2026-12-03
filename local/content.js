import { createHash } from 'node:crypto';
import { Diagnostic, diagnostic } from './diagnostics.js';
import { decode, encode, revision } from './text.js';
import { MEDIA_LIMIT, blobStore, stream, fetchFiles } from './blobs.js';
import { inventory } from './assets.js';
import { inspectImage } from './images.js';
import { dirname, posix } from 'node:path';
import { exportPackage } from './export.js';

const manifestFile = 'manifest.json';
const development = 'development';
const maxResource = MEDIA_LIMIT, maxPackage = 1024 ** 3;
const limit = () => new Diagnostic('SNAPSHOT_LIMIT', 'Development snapshot capacity exceeded.', 413);
const conflict = () => new Diagnostic('CONFLICT', 'Project files changed while preparing this revision. Check disk and retry.', 409);
function failure(error, path) {
  const d = error.diagnostic ?? diagnostic(error);
  return { scope: 'package', profile: development, status: 'failed', diagnostics: [{
    severity: 'error', category: 'workspace', file: path, pointer: '', ...d, code: d.code, message: d.message
  }] };
}
function invalid(report) {
  return Object.assign(new Diagnostic('VALIDATION_FAILED', report.diagnostics[0].message, 422), { report });
}

// A snapshot is an explicit runtime projection, never a static mount of the
// editable directory. Keep all issued revisions readable until the host closes.
export async function contentProject(workspace, engine) {
  const store = await blobStore();
  const published = new Map(), mediaCache = new Map();
  let latest = null, recognised = false, queue = Promise.resolve();
  const serial = fn => { const result = queue.then(fn).finally(() => store.sweep()); queue = result.catch(() => {}); return result; };
  const optBytes = async (path, max) => {
    try { return await workspace.bytes(path, max); }
    catch (e) { if (e.code === 'ENOENT') return null; throw e; }
  };
  const parse = (bytes, file) => engine.parseDocument(new TextDecoder().decode(bytes), { file, pointer: '' });
  const checkManifest = m => {
    const release = engine.releases.get(m?.schemaSet) ?? engine.releases.get('1.0.0');
    release.contracts.check('manifest', m, { file: manifestFile });
    release.contracts.compatible(m, { file: manifestFile });
    return release;
  };
  async function capture(edit) {
    const observed = new Map(), files = new Map(), texts = new Map();
    let size = 0, textSize = 0, path = manifestFile, manifest, release = engine.releases.get('1.0.0');
    const info = { mode: 'project', definitions: [], contexts: [], savedRevision: null,
      schemaSet: release.catalogue.schemaSet, engineApi: release.catalogue.engineApi };
    async function take(file, max, initial) {
      if (observed.has(file)) return texts.get(file);
      path = file;
      if (observed.size >= 8192) throw limit();
      if (max === maxResource) {
        try {
          await workspace.streamFile(file, max, async (fd, stamp) => {
            const cached = mediaCache.get(file);
            const blob = cached?.stamp === stamp && store.has(cached.blob) ? cached.blob :
              await store.put(fd.createReadStream({ autoClose: false }));
            if (mediaCache.size >= 8192) mediaCache.delete(mediaCache.keys().next().value);
            mediaCache.set(file,{ stamp,blob });
            files.set(file, blob); observed.set(file, { stamp, max }); size += blob.size;
          });
        } catch (e) { if (e.code !== 'ENOENT') throw e; observed.set(file, { stamp: null, max }); }
        if (size > maxPackage) throw limit();
        return;
      }
      const source = initial ?? await optBytes(file, max);
      observed.set(file, { hash: source && revision(source), max });
      if (!source) return null;
      const bytes = edit?.path === file ? encode(edit.text, decode(source)) : source;
      size += bytes.length;
      if (size > maxPackage) throw limit();
      textSize += bytes.length;
      if (textSize > 32 * 1024 ** 2) throw limit();
      texts.set(file, bytes); files.set(file, await store.put([bytes]));
      return bytes;
    }
    try {
      const source = await optBytes(manifestFile);
      if (!source) {
        if (recognised) throw new Diagnostic('MANIFEST_MISSING', 'Project manifest disappeared. Restore it and rescan.', 409);
        return { info: { mode: 'directory' } };
      }
      recognised = true;
      // Unsupported content is inspection-only, including in the raw editor.
      if (edit?.path === manifestFile) {
        try { checkManifest(parse(source, manifestFile)); }
        catch (e) { if (e.diagnostic?.code.startsWith('COMPAT.')) throw e; }
      }
      manifest = parse(await take(manifestFile, undefined, source), manifestFile);
      info.requiredSchema = manifest?.schemaSet;
      release = checkManifest(manifest);
      Object.assign(info, { schemaSet: release.catalogue.schemaSet, engineApi: release.catalogue.engineApi,
        capabilities: release.catalogue.capabilities, spatialFields: release.spatialFields, registryFile: manifest.assetRegistry });
      info.packageId = manifest.packageId;
      info.requires = manifest.requires;
      info.definitions = Object.entries(manifest.definitions).map(([ref, file]) => ({ ref, file }));
      info.related = [...new Set([manifestFile, manifest.assetRegistry, ...Object.values(manifest.locales.files)])];
      for (const file of [...Object.values(manifest.definitions), ...info.related]) await take(file);
      const registry = texts.get(manifest.assetRegistry);
      let assets = {};
      if (registry) {
        assets = parse(registry, manifest.assetRegistry);
        release.contracts.check('assets', assets, { file: manifest.assetRegistry });
        for (const asset of Object.values(assets)) for (const variant of asset.variants) await take(variant.path, maxResource);
      }
      // Validate every declared translation table, including non-default ones.
      for (const [language, file] of Object.entries(manifest.locales.files)) {
        if (!files.has(file)) throw invalid({ scope: 'package', profile: development, status: 'failed',
          diagnostics: [{ severity: 'error', category: 'workspace', code: 'FILE_MISSING', file, pointer: '', message: `Missing ${language} text table.` }] });
        release.contracts.check('strings', parse(texts.get(file), file), { file });
      }
      const digest = createHash('sha256');
      for (const key of [...files.keys()].sort()) digest.update(JSON.stringify([key, files.get(key).hash]));
      const id = digest.digest('hex');
      files.set(manifestFile, await store.put([Buffer.from(JSON.stringify({ ...manifest, revision: id }))]));
      const root = 'http://snapshot.invalid/';
      const report = await engine.validatePackage(root, { contracts: release.contracts, mode: development, expectedRevision: id, fetcher: fetchFiles(files) });
      info.report = report;
      // The Engine has verified chapter/profile/scene membership. Read the
      // resulting authoring choices; do not initialise gameplay in Studio.
      const definition = ref => parse(texts.get(manifest.definitions[ref]), manifest.definitions[ref]);
      const docs = new Map();
      for (const {ref,file} of info.definitions) {
        try {
          const doc = definition(ref);
          if (report.status !== 'passed') release.contracts.check(ref.split(':')[0],doc,{file});
          docs.set(ref,doc);
        } catch { /* Invalid definitions are reported by preflight, not indexed as valid. */ }
      }
      info.inventoryRevision = id;
      info.assets = inventory({ manifest, schema: release.schema, docs,
        registry: assets, files, diagnostics: report.diagnostics });
      if (report.status === 'passed') for (const chapter of docs.get(manifest.entryGame).chapters) {
        for (const profile of docs.get(chapter).profiles) info.contexts.push({ chapter, profile, scene: docs.get(profile).scene });
      }
      // Re-sample the whole input set, including missing placeholder resources.
      const verify = async () => {
        for (const [file, { hash, max, stamp }] of observed) {
          if (max === maxResource) {
            let now = null;
            try { now = await workspace.streamFile(file, max, (_fd,s) => s); } catch (e) { if (e.code !== 'ENOENT') throw e; }
            if (now !== stamp) throw conflict();
            continue;
          }
          const bytes = await optBytes(file, max);
          if ((bytes && revision(bytes)) !== hash) throw conflict();
        }
      };
      await verify();
      return { info, id:report.status === 'passed' ? id : null, files, verify, manifest, registry: assets, contracts: release.contracts };
    } catch (e) {
      if (e.code === 'CONFLICT') throw e;
      info.report = e.report ?? failure(e, path);
      info.readOnly = info.report.diagnostics.some(d => d.code.startsWith('COMPAT.'));
      return { info };
    }
  }
  function reserve(c) {
    if (!published.has(c.id) && (published.size >= 256 ||
      [...published.values()].reduce((n,r) => n+r.files.size, c.files.size) > 65536)) throw limit();
  }
  function publish(c) {
    reserve(c);
    if (!published.has(c.id)) {
      published.set(c.id, { files: c.files, manifest: c.manifest, registry: c.registry, contracts: c.contracts });
      store.retain(c.files);
    }
    latest = { packageId: c.info.packageId, defaultRevision: c.id, schemaSet: c.info.schemaSet };
    c.info.savedRevision = c.id;
  }
  async function save(path, expected, text, baseVerify, assignment) {
    const current = await workspace.read(path).catch(e => { if (e.code === 'ENOENT') throw conflict(); throw e; });
    if (current.revision !== expected) throw conflict();
    const c = await capture({ path, text });
    if (c.info.mode === 'directory') return workspace.save(path, expected, text);
    if (!c.id) throw invalid(c.info.report);
    if (assignment && c.files.get(assignment.path)?.hash !== assignment.hash) throw conflict();
    reserve(c);
    const saved = await workspace.save(path, expected, text, async () => { if (baseVerify) await baseVerify(); await c.verify(); });
    publish(c);
    return { ...saved, project: c.info };
  }
  return {
    inspect: () => serial(async () => {
      const c = await capture();
      if (c.id) publish(c);
      return c.info;
    }),
    validate: edit => serial(async () => {
      const c = await capture(edit);
      if (c.files && !c.files.has(edit.path)) return { scope: 'document', profile: development, status: 'pending', diagnostics: [{
        code: 'NOT_REGISTERED', category: 'workspace', severity: 'information', file: edit.path, pointer: '',
        message: 'This file is not a declared runtime resource; Engine preflight does not validate its contents.'
      }] };
      return c.info.report;
    }),
    save: (...args) => serial(() => save(...args)),
    replace: ({ id, index, revision: expected, language }, chunks) => serial(async () => {
      const base = await capture();
      if (!base.info.inventoryRevision || base.info.inventoryRevision !== expected) throw conflict();
      const requirement = base.info.assets.find(a=>a.id===id);
      const asset = requirement && (base.registry[id] ?? {category:requirement.type,variants:[]});
      if (!asset || asset.category !== 'image' || !Number.isInteger(index) || index < 0 || index > asset.variants.length)
        throw new Diagnostic('ASSIGNMENT', 'Select a registered image and an existing or new variant.');
      if (language && !Object.hasOwn(base.manifest.locales.files,language)) throw new Diagnostic('ASSIGNMENT', 'Select a declared language.');
      const upload = await store.put(chunks), image = await inspectImage(upload);
      const file = base.manifest.assetRegistry, folder = dirname(file);
      const path = posix.join(folder, `art-${upload.hash}.${image.format}`);
      const variant = { ...(asset.variants[index] ?? (language ? { language } : {})), path };
      const text = JSON.stringify({ ...base.registry, [id]: { ...asset, variants: asset.variants.toSpliced(index,1,variant) } }, null, 2) + '\n';
      // Copy-on-write media, then CAS the registry. A failed operation may leave
      // an unreferenced hash-named file, never a broken or partially changed mapping.
      try { await workspace.createMedia(path, stream(upload)); }
      catch (e) {
        if (e.code !== 'EEXIST') throw e;
        const existing = await workspace.streamFile(path,maxResource,fd => store.put(fd.createReadStream({ autoClose:false })));
        if (existing.hash !== upload.hash) throw conflict();
      }
      return (await save(file, base.files.get(file).hash, text, base.verify,{path,hash:upload.hash})).project;
    }),
    notes: () => workspace.notes(),
    setNotes: (id, value, expected, projectRevision) => serial(async () => {
      const current = await capture();
      if (!current.id || current.id !== projectRevision) throw conflict();
      const row = current.info.assets.find(a=>a.id===id);
      if (!row) throw new Diagnostic('ASSET_ID','Unknown registered asset.');
      const sidecar = await workspace.notes();
      if (sidecar.revision !== expected) throw conflict();
      if (!['unreviewed','in production','ready for review','approved'].includes(value?.status) ||
          typeof value.name !== 'string' || value.name.length > 200 || typeof value.notes !== 'string' || value.notes.length > 8000)
        throw new Diagnostic('NOTES_INVALID','Invalid asset production metadata.');
      await workspace.writeNotes(expected, { ...sidecar.data, [id]: {
        name:value.name, notes:value.notes, status:value.status, assignmentRevision:row.assignmentRevision
      } });
      return workspace.notes();
    }),
    export: (id, destination) => serial(async () => {
      const fixed = published.get(id);
      if (!fixed) throw new Diagnostic('UNKNOWN_REVISION','Select a published saved revision.',409);
      return exportPackage(workspace,engine,fixed,id,destination);
    }),
    close: async () => { await queue; await store.close(); },
    config: () => latest,
    resource: (id, path) => published.get(id)?.files.get(path)
  };
}
