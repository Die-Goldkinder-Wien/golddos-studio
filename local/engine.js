import { readFile, realpath } from 'node:fs/promises';
import { sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { Diagnostic } from './diagnostics.js';

// Only the operator can choose this trusted installation. No executable module
// or schema is ever imported from the editable project.
export async function loadEngine(directory) {
  const root = pathToFileURL(await realpath(directory) + sep);
  const asset = path => readFile(new URL(path, root));
  const json = async path => JSON.parse(await asset(path));
  const [protocol, validator, { validatePackage, openPackage }, { parseDocument }] = await Promise.all([
    json('dev/contracts/preview-v1.json'), import(new URL('web/contracts/validate.js', root)),
    import(new URL('web/engine/content.js', root)), import(new URL('web/engine/json.js', root))
  ]);
  if (protocol.properties.protocolVersion.const !== 1) {
    throw new Diagnostic('ENGINE_RELEASE', 'Studio requires preview protocol 1.');
  }
  const releases = new Map();
  for (const version of (validator.schemaSets ?? ['1.0.0']).filter(v => ['1.0.0','1.1.0'].includes(v))) {
    const schema = await json(`web/contracts/${version}/schema.json`), catalogue = await json(`web/contracts/${version}/catalogue.json`);
    if (catalogue.schemaSet !== version) throw new Diagnostic('ENGINE_RELEASE', 'Inconsistent installed contract release.');
    const contracts = validator.compileContracts(schema, catalogue);
    const object = schema.$defs.scene.properties.objects.items.$ref.split('/').at(-1);
    const spatialFields = ['x', 'y'].filter(key => schema.$defs[object].properties[key]?.type === 'number');
    releases.set(version, { contracts, catalogue, schema, spatialFields });
  }
  // The host serves the original files from the same release as the validator.
  function staticFile(route) {
    if (route === '/dev/') return asset('dev/index.html');
    if (!/^\/(?:dev\/(?:preview\.js|bridge\.js|contracts\/preview-v1\.json)|web\/(?:engine|contracts|vendor)\/(?:[\w.-]+\/)*[\w.-]+\.(?:js|json|css))$/.test(route) ||
        route.split('/').some(s => s.startsWith('.'))) return null;
    return asset(route.slice(1));
  }
  if (!releases.has('1.0.0')) throw new Diagnostic('ENGINE_RELEASE', 'Missing baseline Engine contracts.');
  return { releases, parseDocument, validatePackage, openPackage, staticFile };
}
