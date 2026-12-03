import { Draft } from './draft.js';

const $ = id => document.getElementById(id);
let folder = '', draft = null, busy = false;
if (location.hash) {
  sessionStorage.setItem('workspace-access', location.hash.slice(1));
  history.replaceState(null, '', '/');
}
const authorization = `Bearer ${sessionStorage.getItem('workspace-access') ?? ''}`;

async function api(route, path = '', changes) {
  const response = await fetch(`/api/${route}?${new URLSearchParams({ path })}`, changes === undefined ? { headers: { authorization } } : {
    method: 'PUT', headers: { authorization, 'Content-Type': 'application/json' }, body: JSON.stringify(changes)
  });
  const data = await response.json();
  if (!response.ok) throw Object.assign(new Error(data.error.message), data.error);
  return data;
}

function render() {
  $('path').textContent = draft?.base.path ?? 'Select a text file';
  $('state').textContent = draft ? `${draft.dirty ? 'Unsaved changes' : 'Saved'} · base ${draft.base.revision.slice(0, 12)}${draft.external ? ' · disk changed' : ''}` : '';
  $('save').disabled = busy || !draft?.dirty || !!draft.external;
  $('check').disabled = $('reload').disabled = $('editor').disabled = busy || !draft;
  $('accept').disabled = $('rescan').disabled = busy;
  $('up').disabled = busy || !folder;
  if ($('editor').value !== (draft?.text ?? '')) $('editor').value = draft?.text ?? '';
  $('comparison').hidden = !draft?.external;
  if (draft?.external) {
    $('original').textContent = draft.base.text;
    $('external').textContent = draft.external.text;
  }
}

async function run(action) {
  if (busy) return;
  busy = true;
  $('message').textContent = '';
  render();
  try { await action(); }
  catch (error) {
    $('message').textContent = `${error.code ?? 'CONNECTION_ERROR'}${error.path ? ` (${error.path})` : ''}: ${error.message}`;
  } finally { busy = false; render(); }
}

const canDiscard = () => !draft?.dirty || window.confirm('Discard unsaved changes in this draft?');
async function openFile(path) {
  if (canDiscard()) draft = new Draft(await api('document', path));
}
async function browse(path) {
  const entries = await api('files', path);
  folder = path;
  $('folder').textContent = `/${path}`;
  $('files').replaceChildren(...entries.map(entry => {
    const item = document.createElement('li'), button = document.createElement('button');
    const file = [path, entry.name].filter(Boolean).join('/');
    button.textContent = entry.name + (entry.kind === 'directory' ? '/' : '');
    button.onclick = () => run(() => entry.kind === 'directory' ? browse(file) : openFile(file));
    item.append(button);
    return item;
  }));
}
const check = async () => draft.observe(await api('document', draft.base.path));
$('editor').oninput = event => { draft.text = event.target.value; render(); };
$('save').onclick = () => run(async () => {
  try {
    const saved = await api('document', draft.base.path, { revision: draft.base.revision, text: draft.text });
    draft = new Draft(saved);
    $('message').textContent = saved.warning ?? 'Saved to disk.';
  } catch (error) {
    if (error.code === 'CONFLICT') {
      try { await check(); } catch { /* Missing/unreadable file: keep draft and original save diagnostic. */ }
    }
    throw error;
  }
});
$('accept').onclick = () => {
  draft.acceptDiskBase();
  $('message').textContent = 'Draft kept against the reviewed disk version. Save to write it.';
  render();
};
$('reload').onclick = () => run(() => openFile(draft.base.path));
$('check').onclick = () => run(check);
$('rescan').onclick = () => run(() => browse(folder));
$('up').onclick = () => run(() => browse(folder.split('/').slice(0, -1).join('/')));
window.addEventListener('focus', () => { if (draft) run(check); });
window.addEventListener('beforeunload', event => {
  if (draft?.dirty) { event.preventDefault(); event.returnValue = ''; }
});
run(async () => { $('project').textContent = (await api('project')).name; await browse(''); });
