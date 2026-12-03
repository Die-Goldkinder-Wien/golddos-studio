import { createHash } from 'node:crypto';
import { Diagnostic, diagnostic } from './diagnostics.js';
import { decode, encode, revision } from './text.js';

const manifestFile = 'manifest.json';
const development = 'development';
const maxResource = 16 * 1024 * 1024, maxPackage = 32 * 1024 * 1024;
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
export function contentProject(workspace, engine) {
  const published = new Map();
  let retained = 0, latest = null, recognised = false, queue = Promise.resolve();
  const serial = fn => { const result = queue.then(fn); queue = result.catch(() => {}); return result; };
  const optBytes = async (path, max) => {
    try { return await workspace.bytes(path, max); }
    catch (e) { if (e.code === 'ENOENT') return null; throw e; }
  };
  const parse = (bytes, file) => engine.parseDocument(new TextDecoder().decode(bytes), { file, pointer: '' });
  const checkManifest = m => {
    engine.contracts.check('manifest', m, { file: manifestFile });
    engine.contracts.compatible(m, { file: manifestFile });
  };
  async function capture(edit) {
    const observed = new Map(), files = new Map();
    let size = 0, path = manifestFile, manifest;
    const info = { mode: 'project', definitions: [], contexts: [], savedRevision: null,
      schemaSet: engine.catalogue.schemaSet, engineApi: engine.catalogue.engineApi,
      capabilities: engine.catalogue.capabilities, spatialFields: engine.spatialFields };
    async function take(file, max, initial) {
      if (observed.has(file)) return files.get(file);
      path = file;
      if (observed.size >= 512) throw limit();
      const source = initial ?? await optBytes(file, max);
      observed.set(file, { hash: source && revision(source), max });
      if (!source) return null;
      const bytes = edit?.path === file ? encode(edit.text, decode(source)) : source;
      size += bytes.length;
      if (size > maxPackage) throw limit();
      files.set(file, bytes);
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
      checkManifest(manifest);
      info.packageId = manifest.packageId;
      info.requires = manifest.requires;
      info.definitions = Object.entries(manifest.definitions).map(([ref, file]) => ({ ref, file }));
      info.related = [...new Set([manifestFile, manifest.assetRegistry, ...Object.values(manifest.locales.files)])];
      for (const file of [...Object.values(manifest.definitions), ...info.related]) await take(file);
      const registry = files.get(manifest.assetRegistry);
      if (registry) {
        const assets = parse(registry, manifest.assetRegistry);
        engine.contracts.check('assets', assets, { file: manifest.assetRegistry });
        for (const asset of Object.values(assets)) for (const variant of asset.variants) await take(variant.path, maxResource);
      }
      // Validate every declared translation table, including non-default ones.
      for (const [language, file] of Object.entries(manifest.locales.files)) {
        if (!files.has(file)) throw invalid({ scope: 'package', profile: development, status: 'failed',
          diagnostics: [{ severity: 'error', category: 'workspace', code: 'FILE_MISSING', file, pointer: '', message: `Missing ${language} text table.` }] });
        engine.contracts.check('strings', parse(files.get(file), file), { file });
      }
      const digest = createHash('sha256');
      for (const key of [...files.keys()].sort()) digest.update(JSON.stringify([key, revision(files.get(key))]));
      const id = digest.digest('hex');
      files.set(manifestFile, Buffer.from(JSON.stringify({ ...manifest, revision: id })));
      const root = 'http://snapshot.invalid/';
      const report = await engine.validatePackage(root, { contracts: engine.contracts, mode: development, expectedRevision: id,
        fetcher: url => {
          const bytes = files.get(url.pathname.slice(1));
          return new Response(bytes ?? null, { status: bytes ? 200 : 404 });
        } });
      info.report = report;
      if (report.status !== 'passed') return { info };
      // The Engine has verified chapter/profile/scene membership. Read the
      // resulting authoring choices; do not initialise gameplay in Studio.
      const definition = ref => parse(files.get(manifest.definitions[ref]), manifest.definitions[ref]);
      for (const chapter of definition(manifest.entryGame).chapters) {
        for (const profile of definition(chapter).profiles) info.contexts.push({ chapter, profile, scene: definition(profile).scene });
      }
      // Re-sample the whole input set, including missing placeholder resources.
      const verify = async () => {
        for (const [file, { hash, max }] of observed) {
          const bytes = await optBytes(file, max);
          if ((bytes && revision(bytes)) !== hash) throw conflict();
        }
      };
      await verify();
      return { info, id, files, verify, size: [...files.values()].reduce((n, b) => n + b.length, 0) };
    } catch (e) {
      if (e.code === 'CONFLICT') throw e;
      info.report = e.report ?? failure(e, path);
      info.readOnly = info.report.diagnostics.some(d => d.code.startsWith('COMPAT.'));
      return { info };
    }
  }
  function reserve(c) {
    if (!published.has(c.id) && (retained + c.size > 128 * 1024 * 1024 || published.size >= 256)) throw limit();
  }
  function publish(c) {
    reserve(c);
    if (!published.has(c.id)) { published.set(c.id, c.files); retained += c.size; }
    latest = { packageId: c.info.packageId, defaultRevision: c.id };
    c.info.savedRevision = c.id;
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
    save: (path, expected, text) => serial(async () => {
      const current = await workspace.read(path).catch(e => { if (e.code === 'ENOENT') throw conflict(); throw e; });
      if (current.revision !== expected) throw conflict();
      const c = await capture({ path, text });
      if (c.info.mode === 'directory') return workspace.save(path, expected, text);
      if (!c.id) throw invalid(c.info.report);
      reserve(c); // No publication failure after the source write.
      const saved = await workspace.save(path, expected, text, c.verify);
      publish(c);
      return { ...saved, project: c.info };
    }),
    config: () => latest,
    resource: (id, path) => published.get(id)?.get(path)
  };
}
