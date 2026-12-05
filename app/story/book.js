import {problem} from '../i18n.js';
// Raw authored definitions at ONE saved revision. Never edit Engine-resolved objects:
// their inherited properties would become accidental per-scene overrides.
import {publishedRoot} from '../workflow.js';
import {pretty} from '../display.js';
import {NAMES_FILE,studioName} from './names.js';

export class StoryBook {
  constructor(info, files, schema, calls) {
    this.info = info;
    this.files = files;
    this.schema = schema;
    this.calls = calls;
    this.manifest = files.get('manifest.json').data;
    this.language = this.manifest.locales.default;
    this.languages = Object.keys(this.manifest.locales.files);
    this.game = this.get(this.manifest.entryGame);
  }

  static async open(info) {
    if (!info?.savedRevision || info.readOnly) throw problem('story.openProject');
    const root = publishedRoot(info.savedRevision);
    const read = async url => {
      const response = await fetch(url);
      if (!response.ok) throw problem('story.readFile',{path:url.pathname});
      return response.json();
    };
    const schemaURL = new URL(`../web/contracts/${info.schemaSet}/schema.json`, import.meta.url);
    if (info.storyNamesError) throw Error(info.storyNamesError);
    const [manifest, schema, {calls}] = await Promise.all([
      read(new URL('manifest.json?source', root)), read(schemaURL), import('../web/engine/story-content.js')
    ]);
    if (Object.hasOwn(info.candidate.files, NAMES_FILE)) throw problem('story.reserved',{path:NAMES_FILE});
    const files = new Map([
      ['manifest.json', {base: info.candidate.originalManifest, data: manifest}],
      [NAMES_FILE, info.storyNames]
    ]);
    // The complete definition graph lets us tell if text is used elsewhere,
    // including in an event or a menu. Media bytes are not needed.
    const paths = [...new Set([...Object.values(manifest.definitions), ...Object.values(manifest.locales.files)])];
    const remaining = paths.values();
    const worker = async () => {
      for (const path of remaining) {
        const data = await read(new URL(path, root));
        files.set(path, {base: info.candidate.files[path], data});
      }
    };
    await Promise.all(Array.from({length: Math.min(6, paths.length)}, worker));
    return new StoryBook(info, files, schema, calls);
  }

  get(ref) {
    const doc = this.files.get(this.manifest.definitions[ref])?.data;
    if (!doc) throw problem('story.definitionMissing',{ref});
    return doc;
  }

  refs(kind) { return Object.keys(this.manifest.definitions).filter(ref => ref.startsWith(`${kind}:`)); }
  supports(kind) { return !!this.schema.$defs[kind]; }
  table(tag = this.language) { return this.files.get(this.manifest.locales.files[tag]).data; }

  name(ref) {
    const doc = this.files.get(this.manifest.definitions[ref])?.data;
    if (!doc) return pretty(ref);
    const key = doc.title ?? (['speaker','item'].includes(doc.kind) ? doc.name : null);
    const title = key ? this.table()[key] : null;
    return (typeof title === 'string' && title) || studioName(this.files.get(NAMES_FILE).data,ref,this.language) || pretty(doc.id);
  }

  chaptersOf(scene) { return this.game.chapters.filter(ref => this.get(ref).scenes.includes(scene)); }
  scenesAt(location) { return this.refs('scene').filter(ref => this.get(ref).location === location); }
  scenesWith(entity) { return this.refs('scene').filter(ref => this.get(ref).objects.some(o => o.entity === entity)); }
  // A shared scene must not lead to an exit outside ANY of its chapters.
  exitsFrom(scene) {
    const parents = this.chaptersOf(scene);
    return this.refs('scene').filter(ref => parents.every(ch => this.get(ch).scenes.includes(ref)));
  }
  characters() { return this.refs('entity').filter(ref => this.get(ref).category === 'character'); }
  objects() { return this.refs('entity').filter(ref => this.get(ref).category !== 'character'); }
  usesOf(value) {
    const has = part => part===value || (!!part && typeof part==='object' && Object.values(part).some(has));
    return Object.keys(this.manifest.definitions).filter(ref=>ref!==value && has(this.get(ref)));
  }
  speakerOf(ref) {
    const saved = this.files.get(NAMES_FILE).data.speakers?.[ref];
    return this.get(ref).template.sprite?.speaker ?? (Object.hasOwn(this.manifest.definitions, saved) ? saved : null);
  }
  images() { return this.info.assets.filter(a => a.type === 'image').map(a => a.id); }
}
