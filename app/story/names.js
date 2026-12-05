import {problem} from '../i18n.js';

// The runtime has no display name for locations or entities. Keep those names
// in an ordinary project-side file so the same transaction/history covers them.
export const NAMES_FILE = '_studio/story-names.json';

export async function readNames(api) {
  const {revision} = await api('fingerprint', NAMES_FILE);
  if (!revision) return {base: null, data: {version: 1, names: {}}};
  const file = await api('document', NAMES_FILE);
  const data = JSON.parse(file.text);
  if (data?.version !== 1 || !data.names || typeof data.names !== 'object' ||
      Array.isArray(data.names) || Object.values(data.names).some(v => typeof v !== 'string')) {
    throw problem('story.unknownFormat',{path:NAMES_FILE});
  }
  return {base: file.revision, data};
}
