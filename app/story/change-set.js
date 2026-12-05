import {t, problem} from '../i18n.js';
import {prepare, accept} from '../workflow.js';
import {NAMES_FILE} from './names.js';

export function required(value, label) {
  const text = String(value ?? '').trim();
  if (!text) throw problem('story.required',{field:label});
  return text;
}

export function positive(value, label) {
  const number = Number(value);
  if (!Number.isFinite(number) || number <= 0) throw problem('story.positive',{field:label});
  return number;
}

export function slug(value, fallback = 'neu') {
  const id = String(value).toLowerCase().replaceAll('ß', 'ss').normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
  return /^[a-z]/.test(id) ? id : id ? `${fallback}-${id}` : fallback;
}

export function unique(stem, occupied) {
  let value = stem;
  for (let n = 2; occupied(value); n++) value = `${stem}-${n}`;
  return value;
}

// Conservative: even an incidental match counts as a possible second use.
function mentions(value, key) {
  if (value === key) return 1;
  if (!value || typeof value !== 'object') return 0;
  return Object.values(value).reduce((n, item) => n >= 2 ? n : n + mentions(item, key), 0);
}

// One editorial command = one candidate = one history entry. Copy-on-write
// means visiting a form never rewrites or reformats any source files.
export class ChangeSet {
  constructor(book) {
    this.book = book;
    this.changes = new Map();
  }

  read(path) { return this.changes.get(path) ?? this.book.files.get(path)?.data; }
  edit(path) {
    if (!this.changes.has(path)) {
      if (!this.book.files.has(path)) throw problem('story.fileMissing',{path});
      this.changes.set(path, structuredClone(this.read(path)));
    }
    return this.changes.get(path);
  }
  get manifest() { return this.read('manifest.json'); }
  has(ref, kind) { return typeof ref === 'string' && ref.startsWith(`${kind}:`) && Object.hasOwn(this.manifest.definitions, ref); }
  doc(ref) {
    const result = this.read(this.manifest.definitions[ref]);
    if (!result) throw problem('story.definitionMissing',{ref});
    return result;
  }
  update(ref) { return this.edit(this.manifest.definitions[ref]); }
  alias(ref, name) { this.edit(NAMES_FILE).names[ref] = required(name, t('common.name')); }

  create(kind, name, fields) {
    if (!this.book.supports(kind)) throw problem('story.unsupportedKind',{kind});
    const defs = this.edit('manifest.json').definitions;
    const pathFor = id => `story/${kind}/${id}.json`;
    const usedPaths = new Set([...Object.keys(this.book.info.candidate.files), ...Object.values(defs)].map(p => p.toLowerCase()));
    const id = unique(slug(name, kind), k => Object.hasOwn(defs, `${kind}:${k}`) || usedPaths.has(pathFor(k)));
    const ref = `${kind}:${id}`;
    defs[ref] = pathFor(id);
    this.changes.set(defs[ref], {kind, id, ...fields});
    return ref;
  }

  capability(id) {
    const installed = this.book.info.capabilities.find(cap => cap.id === id);
    if (!installed) throw problem('story.unsupportedAction',{id});
    this.edit('manifest.json').requires.capabilities[id] = installed.version;
  }

  // Keep the key stable for later edits, unless it is shared (e.g. scene
  // title and HUD headline). Explicit global text changes belong in "Texte".
  text(owner, field, values, previous) {
    const {languages, language} = this.book;
    required(values[language], t('story.projectText'));
    const tables = this.manifest.locales.files;
    // Keep an untouched translation verbatim, including intentional spacing.
    const valueFor=tag=>{
      const input=values[tag]??'';
      return previous&&input===this.read(tables[tag])[previous]?input:input.trim();
    };
    if (previous && languages.every(tag => (this.read(tables[tag])[previous] ?? '') === valueFor(tag))) return previous;
    const stem = `story.${owner.replace(':', '.')}.${field}`;
    const uses = previous && Object.values(this.manifest.definitions).reduce(
      (n, path) => n >= 2 ? n : n + mentions(this.read(path), previous), 0);
    const key = uses === 1 && !previous.startsWith('engine.') ? previous :
      unique(stem, k => languages.some(tag => Object.hasOwn(this.read(tables[tag]), k)));
    const updates = new Map();
    for (const tag of languages) {
      const path = tables[tag], value = valueFor(tag);
      if (updates.has(path) && updates.get(path) !== value) throw problem('story.sharedFile',{path});
      updates.set(path, value);
    }
    for (const [path, value] of updates) {
      if(key===previous&&this.read(path)[key]===value)continue;
      if (value) this.edit(path)[key] = value;
      else if (Object.hasOwn(this.read(path), key)) delete this.edit(path)[key];
    }
    return key;
  }

  async commit() {
    const edits = [];
    for (const [path, data] of this.changes) {
      const source = this.book.files.get(path);
      if (source?.base != null && JSON.stringify(source.data) === JSON.stringify(data)) continue;
      edits.push({path, base: source?.base ?? null, text: JSON.stringify(data, null, 2) + '\n'});
    }
    if (edits.length) await accept(await prepare(edits, this.book.info.savedRevision));
  }
}
