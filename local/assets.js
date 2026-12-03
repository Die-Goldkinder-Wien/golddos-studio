import { createHash } from 'node:crypto';

// Walk only Engine-declared typed references. Both released schemas use
// $defs/ref and stable namespaces; file names and free text are never edges.
export function references(schema, declaration, value, pointer = '', result = []) {
  if (value == null || !declaration) return result;
  const name = declaration.$ref?.split('/').at(-1);
  if (name === 'ref') { result.push({ ref: value, pointer }); return result; }
  const spec = name ? schema.$defs[name] : declaration;
  if (Array.isArray(value)) value.forEach((v,i) => references(schema, spec?.items, v, `${pointer}/${i}`, result));
  else if (typeof value === 'object') for (const [k,v] of Object.entries(value)) {
    references(schema, spec?.properties?.[k] ?? spec?.additionalProperties, v,
      `${pointer}/${k.replaceAll('~','~0').replaceAll('/','~1')}`, result);
  }
  return result;
}

export function inventory({ manifest, schema, docs, registry, files, diagnostics }) {
  const rows = new Map(Object.entries(registry).map(([id,a]) => [id, {
    id, type: a.category, uses: [], variants: a.variants.map(v => ({
      ...v, available: files.has(v.path), bytes: files.get(v.path)?.size ?? 0
    }))
  }]));
  const chapters = [...docs].filter(([,d]) => d.kind === 'chapter');
  const scenes = [...docs].filter(([,d]) => d.kind === 'scene');
  for (const [ref,doc] of docs) {
    const contexts = doc.kind === 'scene' ? [ref] : scenes.filter(([,d]) => d.location === ref).map(([r]) => r);
    for (const edge of references(schema, schema.$defs[doc.kind], doc)) {
      if (typeof edge.ref !== 'string' || !edge.ref.startsWith('asset:')) continue;
      if (!rows.has(edge.ref)) rows.set(edge.ref, { id: edge.ref, type: 'image', uses: [], variants: [], unregistered: true });
      rows.get(edge.ref).uses.push({ ref, file: manifest.definitions[ref], pointer: edge.pointer, scenes: contexts,
        chapters: chapters.filter(([,c]) => contexts.some(s => c.scenes.includes(s))).map(([r]) => r) });
    }
  }
  return [...rows.values()].map(row => ({ ...row,
    assignmentRevision: createHash('sha256').update(JSON.stringify(row.variants.map(v =>
      [v.path,v.language ?? null,files.get(v.path)?.hash ?? null]))).digest('hex'),
    requirement: row.uses.length ? 'required' : 'unreferenced',
    availability: diagnostics.some(d => d.ref === row.id && d.code === 'ASSET.PLACEHOLDER') ? 'placeholder' :
      row.variants.some(v => v.available) ? 'available' : 'missing'
  }));
}
