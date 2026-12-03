import { cp, mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { openWorkspace } from '../local/workspace.js';
import { loadEngine } from '../local/engine.js';
import { serve } from '../local/http.js';

export async function conformance(t, { adventure = false, exportToSource = false } = {}) {
  const release = process.env.GOLDDOS_ENGINE;
  if (!release) throw new Error('Set GOLDDOS_ENGINE to the official M0 installation before running integration tests.');
  const engine = await loadEngine(release);
  const root = await mkdtemp(join(tmpdir(), 'studio-conformance-'));
  const exportDirectory = exportToSource ? root : await mkdtemp(join(tmpdir(),'studio-export-'));
  await cp(join(release, 'web/content',adventure ? 'adventure' : ''), root, { recursive: true });
  const workspace = await openWorkspace(root);
  const host = await serve(workspace, engine,{ exportDirectory });
  const { origin, hash } = new URL(host.url);
  const auth = { authorization: `Bearer ${hash.slice(1)}`, origin };
  let cookie;
  async function api(route, path = '', value, method = 'PUT') {
    const res = await fetch(`${origin}/api/${route}?${new URLSearchParams({ path })}`, {
      headers: { ...auth, 'Content-Type': 'application/json' },
      method: value ? method : 'GET', body: value && JSON.stringify(value)
    });
    if (res.headers.has('set-cookie')) cookie = res.headers.get('set-cookie').split(';')[0];
    return { status: res.status, data: await res.json() };
  }
  let closed = false;
  const stop = async () => { if (!closed) { closed = true; await host.close(); await workspace.close(); } };
  t.after(async () => { await stop(); await rm(root, { recursive: true, force: true }); if (!exportToSource) await rm(exportDirectory,{recursive:true,force:true}); });
  const upload = async (id, index, revision, bytes) => {
    const r = await fetch(`${origin}/api/asset-file?${new URLSearchParams({id,index,revision})}`,{
      method:'PUT',headers:{ ...auth,'Content-Type':'application/octet-stream' },body:bytes
    });
    return { status:r.status, data:await r.json() };
  };
  return { root, workspace, url: host.url, api, origin, upload, exportDirectory, stop,
    resource: (id, path) => fetch(`${origin}/dev/published/${id}/${path}`, { headers: { cookie } }) };
}
