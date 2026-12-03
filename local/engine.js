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
  const [schema, catalogue, protocol, { compileContracts }, { validatePackage }, { parseDocument }] = await Promise.all([
    json('web/contracts/1.0.0/schema.json'), json('web/contracts/1.0.0/catalogue.json'),
    json('dev/contracts/preview-v1.json'), import(new URL('web/contracts/validate.js', root)),
    import(new URL('web/engine/content.js', root)), import(new URL('web/engine/json.js', root))
  ]);
  if (catalogue.schemaSet !== '1.0.0' || protocol.properties.protocolVersion.const !== 1) {
    throw new Diagnostic('ENGINE_RELEASE', 'Studio M1 requires schema set 1.0.0 and preview protocol 1.');
  }
  const contracts = compileContracts(schema, catalogue);
  const object = schema.$defs.scene.properties.objects.items.$ref.split('/').at(-1);
  const spatialFields = ['x', 'y'].filter(key => schema.$defs[object].properties[key]?.type === 'number');
  // The host serves the original files from the same release as the validator.
  function staticFile(route) {
    if (route === '/dev/') return asset('dev/index.html');
    if (!/^\/(?:dev\/(?:preview\.js|bridge\.js|contracts\/preview-v1\.json)|web\/(?:engine|contracts|vendor)\/(?:[\w.-]+\/)*[\w.-]+\.(?:js|json|css))$/.test(route) ||
        route.split('/').some(s => s.startsWith('.'))) return null;
    return asset(route.slice(1));
  }
  return { contracts, catalogue, parseDocument, validatePackage, spatialFields, staticFile };
}
