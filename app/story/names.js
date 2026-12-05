import {problem} from '../i18n.js';

// The runtime has no display name for locations or entities. Keep those names
// in an ordinary project-side file so the same transaction/history covers them.
export const NAMES_FILE = '_studio/story-names.json';
const record=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const stringMap=v=>record(v)&&Object.values(v).every(s=>typeof s==='string');
export const studioName=(meta,ref,language)=>meta?.chapterTitles?.[ref]?.[language]||meta?.names[ref];

export async function readNames(api) {
  const {revision} = await api('fingerprint', NAMES_FILE);
  if (!revision) return {base: null, data: {version: 1, names: {}}};
  const file = await api('document', NAMES_FILE);
  const data = JSON.parse(file.text);
  if (data?.version !== 1 || !stringMap(data.names) || (data.speakers!==undefined && !stringMap(data.speakers)) ||
      [data.characters,data.chapterTitles].some(map=>map!==undefined&&(!record(map)||!Object.values(map).every(stringMap)))) {
    throw problem('story.unknownFormat',{path:NAMES_FILE});
  }
  return {base: file.revision, data};
}
