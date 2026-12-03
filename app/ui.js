import { Draft } from './draft.js';
import { Authoring, showReport, diagnosticText } from './authoring.js';
import { Preview } from './preview.js';
import { Production } from './production.js';

const $ = id => document.getElementById(id);
let folder = '', draft = null, busy = false;
const authoring = new Authoring();
const preview = new Preview(() => render());
if (location.hash) {
  sessionStorage.setItem('workspace-access', location.hash.slice(1));
  history.replaceState(null, '', '/');
}
const authorization = `Bearer ${sessionStorage.getItem('workspace-access') ?? ''}`;
const production = new Production({ api, token: authorization, run, draft:() => draft, changed:async info => {
  await updateProject(info);
  if (draft && !draft.dirty && draft.base.path === info.registryFile) draft.observe(await api('document',draft.base.path));
  $('previewDiagnostic').textContent = 'New saved revision available. Refresh scene to apply.';
} });
async function updateProject(info) {
  info.exportDirectory ??= authoring.info?.exportDirectory;
  await authoring.selectProject(info); await production.load(info);
}

async function api(route, path = '', changes, method = 'PUT') {
  const response = await fetch(`/api/${route}?${new URLSearchParams({ path })}`, changes === undefined ? { headers: { authorization } } : {
    method, headers: { authorization, 'Content-Type': 'application/json' }, body: JSON.stringify(changes)
  });
  const data = await response.json();
  if (!response.ok) throw Object.assign(new Error(data.error.message), data.error);
  return data;
}

function render() {
  $('path').textContent = draft?.base.path ?? 'Select a text file';
  $('state').textContent = draft ? `${draft.dirty ? 'Unsaved changes' : 'Saved'} · base ${draft.base.revision.slice(0, 12)}${draft.external ? ' · disk changed' : ''}` : '';
  const project = authoring.info;
  for (const id of ['replaceAsset','applyProperty']) $(id).disabled = busy;
  $('save').disabled = busy || !draft?.dirty || !!draft.external || !!project?.readOnly;
  $('editor').readOnly = !!project?.readOnly;
  $('validate').disabled = busy || !draft || project?.mode !== 'project';
  $('openDefinition').disabled = busy || !$('definitions').value;
  $('launch').disabled = busy || !project?.savedRevision || !$('profile').value;
  $('enter').disabled = $('launch').disabled || !['active','idle'].includes(preview.state);
  $('refreshPreview').disabled = $('resetPreview').disabled = busy || preview.state !== 'active' || !project?.savedRevision;
  $('statusPreview').disabled = busy || !preview.channel;
  $('previewState').textContent = [preview.state, preview.context?.chapter, preview.context?.scene].filter(Boolean).join(' · ');
  $('runningRevision').textContent = preview.running ?? 'none';
  $('runningLabel').textContent = preview.state === 'disconnected' ? 'last confirmed revision' : 'running revision';
  $('check').disabled = $('reload').disabled = $('editor').disabled = busy || !draft;
  $('accept').disabled = $('rescan').disabled = busy;
  $('up').disabled = busy || !folder;
  if ($('editor').value !== (draft?.text ?? '')) $('editor').value = draft?.text ?? '';
  $('comparison').hidden = !draft?.external;
  if (draft?.external) {
    $('original').textContent = draft.base.text;
    $('external').textContent = draft.external.text;
  }
  authoring.form(draft, busy, editText);
}

async function run(action) {
  if (busy) return;
  busy = true;
  $('message').textContent = '';
  render();
  try { await action(); }
  catch (error) {
    $('message').textContent = `${error.code ?? 'CONNECTION_ERROR'}${error.path ? ` (${error.path})` : ''}: ${error.message}`;
    if (error.report) showReport(error.report, 'Save candidate');
  } finally { busy = false; render(); }
}

const canDiscard = () => !draft?.dirty || window.confirm('Discard unsaved changes in this draft?');
async function openFile(path) {
  if (canDiscard()) {
    draft = new Draft(await api('document', path));
    production.follow(path);
    showReport(authoring.info?.report);
  }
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
const check = async () => {
  const disk = await api('document', draft.base.path);
  const changed = disk.revision !== (draft.external ?? draft.base).revision;
  draft.observe(disk);
  if (changed && authoring.info?.mode === 'project') await inspectProject();
};
const editText = text => {
  draft.text = text;
  if (authoring.info?.mode === 'project') $('validation').textContent = 'Draft not yet validated.';
  render();
};
$('editor').oninput = event => editText(event.target.value);
$('validate').onclick = () => run(async () => showReport(await api('validate', draft.base.path, { text: draft.text }, 'POST'), `Draft: ${draft.base.path}`));
$('openDefinition').onclick = () => run(() => openFile($('definitions').value));
$('save').onclick = () => run(async () => {
  try {
    const saved = await api('document', draft.base.path, { revision: draft.base.revision, text: draft.text });
    draft = new Draft(saved);
    if (saved.project) {
      await updateProject(saved.project);
      if (preview.running && preview.running !== saved.project.savedRevision) $('previewDiagnostic').textContent = 'New saved revision available. Refresh scene to apply.';
    }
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
async function inspectProject() {
  const project = await api('project');
  $('project').textContent = project.name;
  await updateProject(project);
}
$('rescan').onclick = () => run(async () => { await inspectProject(); await browse(folder); });
$('up').onclick = () => run(() => browse(folder.split('/').slice(0, -1).join('/')));
window.addEventListener('focus', () => { if (draft) run(check); });
window.addEventListener('beforeunload', event => {
  if (draft?.dirty) { event.preventDefault(); event.returnValue = ''; }
});
const ctx = () => JSON.parse($('profile').value);
const previewAction = action => run(async () => {
  try {
    const reply = await action();
    $('previewDiagnostic').textContent = `Engine acknowledged ${reply.operation} · ${reply.runningRevision ?? 'idle'}`;
  } catch (e) {
    $('previewDiagnostic').textContent = e.diagnostic ? diagnosticText(e.diagnostic) : e.message;
  }
});
$('launch').onclick = () => previewAction(() => preview.open(authoring.info, ctx()));
$('enter').onclick = () => previewAction(() => preview.change('selectContext', authoring.info.savedRevision, ctx()));
$('refreshPreview').onclick = () => previewAction(() => preview.change('refresh', authoring.info.savedRevision));
$('resetPreview').onclick = () => previewAction(() => preview.change('reset', authoring.info.savedRevision));
$('statusPreview').onclick = () => previewAction(() => ['disconnected','incompatible'].includes(preview.state)
  ? preview.connect(authoring.info) : preview.request('status', {}));
// A closed tab cannot broadcast a reliable goodbye. Verify liveness without
// issuing a mutation; the last confirmed revision survives a timeout.
setInterval(async () => {
  if (!busy && !preview.pending && preview.state === 'active') {
    try { await preview.request('status', {}); } catch { /* state now shows disconnected */ }
  }
}, 5000);
window.addEventListener('pagehide', () => preview.close(), { once: true });
run(async () => { await inspectProject(); await browse(''); });
