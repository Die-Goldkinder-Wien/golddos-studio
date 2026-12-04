import { Draft } from './draft.js';
import { Authoring, showReport, diagnosticText } from './authoring.js';
import { Preview } from './preview.js';
import { Production } from './production.js';
import { api, inspect, checkDraft, liveDraft, saveDraft } from './workflow.js';
import {reviewPanel} from './review.js';

const $ = id => document.getElementById(id);
let folder = '', draft = null, busy = false;
const authoring = new Authoring();
const preview = new Preview(() => render());
const production = new Production({ api, run, draft:() => draft, changed:async info => {
  await updateProject(info);
  if (draft && !draft.dirty && draft.base.path === info.registryFile) draft.observe(await api('document',draft.base.path));
  await notifySaved();
} });
async function updateProject(info) {
  info.exportDirectory ??= authoring.info?.exportDirectory;
  await authoring.selectProject(info); await production.load(info);
}

function render() {
  $('path').textContent = draft?.base.path ?? 'Select a text file';
  $('state').textContent = draft ? `${draft.dirty ? 'Unsaved changes' : 'Saved'} · base ${draft.base.revision.slice(0, 12)}${draft.external ? ' · disk changed' : ''}` : '';
  const project = authoring.info;
  for (const id of ['replaceAsset','applyProperty']) $(id).disabled = busy;
  $('save').disabled = busy || !draft?.dirty || !!draft.external || !!project?.readOnly;
  $('editor').readOnly = !!project?.readOnly;
  $('validate').disabled = busy || project?.mode !== 'project';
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

const backStack=[];
const canDiscard = () => !draft?.dirty || window.confirm('Discard unsaved changes in this draft?');
async function openFile(path,remember=true) {
    if (canDiscard()) {
    const next=new Draft(await api('document',path));
    if(remember && draft && draft.base.path!==path){backStack.push(draft.base.path);if(backStack.length>40)backStack.shift();}
    draft = next;
    $('editor').readOnly=!!authoring.info?.readOnly;
    if([...$('definitions').options].some(o=>o.value===path))$('definitions').value=path;
    production.follow(path);
    const ref=authoring.info?.definitions?.find(d=>d.file===path)?.ref;
    $('validationScope').value=/^(chapter|scene):/.test(ref??'')?ref:'';
    showReport(authoring.info?.report);
    if(path==='manifest.json'&&authoring.info?.schemaSets){
      try{
        const m=JSON.parse(next.text);
        if(!authoring.info.schemaSets.includes(m.schemaSet))$('message').textContent=`Unsupported schema ${m.schemaSet}. Installed: ${authoring.info.schemaSets.join(', ')}.`;
      }catch{/* malformed input remains visible for repair */}
    }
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
let editSequence=0;
const editText = text => {
  draft.text = text;
  const seq=++editSequence, current=draft;
  if (authoring.info?.mode==='project') setTimeout(async()=>{
    if (seq!==editSequence||current!==draft||busy||!draft.dirty||!$('liveChecks').checked) return;
    const report=await liveDraft(current,authoring.info).catch(e=>({profile:'development',status:'failed',diagnostics:[{code:e.code??'VALIDATION',message:e.message}]}));
    if(seq===editSequence&&current===draft&&!busy) showReport(report,'Draft');
  },600);
  if (authoring.info?.mode === 'project') $('validation').textContent = 'Draft not yet validated.';
  render();
};
$('editor').oninput = event => editText(event.target.value);
$('validate').onclick = () => run(async () => showReport((await checkDraft(draft,authoring.info,$('validationProfile').value,$('validationScope').value)).report, draft?`Draft: ${draft.base.path}`:'Saved project'));
$('openDefinition').onclick = () => run(() => openFile($('definitions').value));
$('backDefinition').onclick=()=>run(async()=>{if(backStack.length)await openFile(backStack.pop(),false);});
$('save').onclick = () => run(async () => {
  try {
    const saved = await saveDraft(draft,authoring.info);
    draft = new Draft(saved);
    if(saved.packageRevision!==authoring.info.savedRevision)await inspectProject(saved.report);
    await notifySaved();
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
async function inspectProject(verified) {
  const project = await inspect(verified);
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
async function notifySaved() {
  const revision=authoring.info?.savedRevision;
  if (!revision || !preview.running || preview.running===revision) return;
  if (!$('autoRefresh').checked || preview.state!=='active' || preview.pending) {
    $('previewDiagnostic').textContent='New saved revision available. Refresh scene to apply.';return;
  }
  try {const r=await preview.change('refresh',revision);$('previewDiagnostic').textContent=`Engine acknowledged refresh · ${r.runningRevision}`;}
  catch(e){$('previewDiagnostic').textContent=e.diagnostic?diagnosticText(e.diagnostic):e.message;}
}
const previewAction = action => run(async () => {
  try {
    const reply = await action();
    $('previewDiagnostic').textContent = `Engine acknowledged ${reply.operation} · ${reply.runningRevision ?? 'idle'}`;
  } catch (e) {
    $('previewDiagnostic').textContent = e.diagnostic ? diagnosticText(e.diagnostic) : e.message;
  }
});
$('launch').onclick = () => previewAction(() => preview.open(authoring.info, ctx()));
$('attachPreview').onclick=()=>previewAction(async()=>{preview.pair($('previewSession').value.trim());return preview.connect(authoring.info);});
$('enter').onclick = () => previewAction(() => preview.change('selectContext', authoring.info.savedRevision, ctx()));
$('refreshPreview').onclick = () => previewAction(() => preview.change('refresh', authoring.info.savedRevision));
$('resetPreview').onclick = () => previewAction(() => preview.change('reset', authoring.info.savedRevision));
$('statusPreview').onclick = () => previewAction(() => ['disconnected','incompatible'].includes(preview.state)
  ? preview.connect(authoring.info) : preview.request('status', {}));
$('inspectPreview').onclick=()=>previewAction(async()=>{const r=await preview.request('inspect',{});$('inspection').textContent=JSON.stringify(r.inspection,null,2);return r;});
// A closed tab cannot broadcast a reliable goodbye. Verify liveness without
// issuing a mutation; the last confirmed revision survives a timeout.
setInterval(async () => {
  if (!busy && !preview.pending && preview.state === 'active') {
    try { await preview.request('status', {}); } catch { /* state now shows disconnected */ }
  }
}, 5000);
window.addEventListener('pagehide', () => preview.close(), { once: true });
reviewPanel({run,refresh:async()=>{if(draft&&!draft.dirty){try{draft=new Draft(await api('document',draft.base.path));}catch{draft=null;}}await inspectProject();await browse(folder);await notifySaved();},project:()=>authoring.info,draft:()=>draft});
window.addEventListener('studio-diagnostic',event=>run(async()=>{
  const {file,pointer}=event.detail;await openFile(file);
  if(draft?.base.path!==file||!pointer)return;
  render();const choice=[...$('property').options].find(o=>o.text===pointer);
  if(choice){$('property').value=choice.value;$('property').dispatchEvent(new Event('change'));$('property').focus();}
}));
run(async () => { await inspectProject(); await browse(''); });
