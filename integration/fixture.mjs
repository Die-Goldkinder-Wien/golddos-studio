import { cp, mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { openWorkspace } from '../local/workspace.js';
import { loadEngine } from '../local/engine.js';
import { serve } from '../local/http.js';

export async function conformance(t) {
  const release = process.env.GOLDDOS_ENGINE;
  if (!release) throw new Error('Set GOLDDOS_ENGINE to the official M0 installation before running integration tests.');
  const engine = await loadEngine(release);
  const root = await mkdtemp(join(tmpdir(), 'studio-conformance-'));
  await cp(join(release, 'web/content'), root, { recursive: true });
  const workspace = await openWorkspace(root);
  const host = await serve(workspace, engine);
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
  t.after(async () => { await host.close(); await workspace.close(); await rm(root, { recursive: true, force: true }); });
  return { root, workspace, url: host.url, api, origin,
    resource: (id, path) => fetch(`${origin}/dev/published/${id}/${path}`, { headers: { cookie } }) };
}
