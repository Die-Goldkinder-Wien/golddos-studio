import { Draft } from './draft.js';
import { Authoring, showReport, diagnosticText } from './authoring.js';
import { Preview } from './preview.js';
import { Production } from './production.js';
import { api, inspect, checkDraft, liveDraft, saveDraft } from './workflow.js';
import {reviewPanel} from './review.js';
import {Workbench} from './workbench.js';
import {labelOf} from './display.js';
import {isStoryView} from './story/library.js';

const $ = id => document.getElementById(id);
let folder = '', draft = null, busy = false, bench, task='';
const undo=[],redo=[];
let lastInput=null,lastTime=0;
const clearEdits=()=>{undo.length=redo.length=0;lastInput=null;};
const authoring = new Authoring();
const preview = new Preview(() => render());
const production = new Production({ api, run, render, draft:() => draft, changed:async info => {
  await updateProject(info);
  if (draft && !draft.dirty && draft.base.path === info.registryFile) draft.observe(await api('document',draft.base.path));
  await notifySaved();
} });
async function updateProject(info) {
  info.exportDirectory ??= authoring.info?.exportDirectory;
  await authoring.selectProject(info); await production.load(info);
  await bench.load(info);
}

function render() {
  $('appframe').setAttribute('aria-busy',String(busy));
  $('path').textContent = draft?.base.path ?? 'Keine Datei geöffnet';
  const project = authoring.info;
  const file=!!$('importFile').files.length,mediaPending=file||production.noteDirty;
  for(const button of document.querySelectorAll('.spaces [data-view],.menus [data-view]')){
    const view=button.dataset.view;
    button.disabled=busy||(isStoryView(view)?!project?.savedRevision:view==='scenes'?!bench?.entry:view==='media'?!project?.inventoryRevision:!bench?.language);
  }
  for(const id of ['sceneNav','textLanguages','sceneObjects','objectArt','assetGrid'])$(id).inert=busy;
  const mediaSave=bench?.view==='media'&&mediaPending&&!draft?.dirty;
  const unsaved=draft?.dirty||mediaPending;
  for(const id of ['editThisScene','addAppearance','appearanceAction','promoteObject']){
    const unavailable=id==='addAppearance'&&!project?.characterTemplates;
    $(id).disabled=busy||!!unsaved||!!draft?.external||!project?.savedRevision||unavailable;
    $(id).title=unsaved?'Speichere zuerst deinen Entwurf.':unavailable?'Dieses Projektschema kennt noch keine Figurenvorlagen.':'';
  }
  $('storyRecord').inert=$('storyList').inert=busy;
  $('state').textContent = busy?task:draft?.external?'Datei geändert':draft?.dirty?'Entwurf ungespeichert':mediaPending?'Medium ungespeichert':project?.readOnly?'Schreibgeschützt':project?'Gespeichert':'Wird geöffnet …';
  $('state').dataset.tone=draft?.external?'error':unsaved?'dirty':'saved';
  $('replaceAsset').disabled=busy||!file||!!draft?.dirty||!production.current();
  $('importFile').disabled=busy||!!draft?.dirty||!!project?.readOnly||production.noteDirty;
  for(const id of ['assetName','assetNotes','reviewStatus'])$(id).disabled=busy||file||!!draft?.dirty;
  $('saveNotes').disabled=busy||!production.noteDirty||!project?.savedRevision||!!$('notesProblem').textContent;
  if(mediaPending&&production.matches){$('previousAssets').disabled=$('nextAssets').disabled=true;}
  else if(production.matches){$('previousAssets').disabled=!production.page;$('nextAssets').disabled=(production.page+1)*50>=production.matches.length;}
  for(const id of ['variant','scope','assetSearch','assetType','assetSort','requirement','availability','productionFilter','sharedOnly','rescan'])$(id).disabled=busy||mediaPending;
  $('mediaTypes').inert=!!mediaPending||busy;
  $('applyProperty').disabled=busy||!!project?.readOnly;
  $('save').disabled = $('menuSave').disabled=busy||(!draft?.dirty&&!mediaSave)||!!draft?.external||!!project?.readOnly;
  $('undoEdit').disabled=busy||!undo.length;$('redoEdit').disabled=busy||!redo.length;
  $('exportDirty').hidden=!unsaved;
  $('exportPackage').disabled=busy||!!unsaved||!project?.exportDirectory||!project?.savedRevision;
  $('editor').readOnly = !!project?.readOnly;
  $('validate').disabled = busy || project?.mode !== 'project';
  $('openDefinition').disabled = busy || !$('definitions').value;
  $('launch').disabled = busy || !!unsaved || !project?.savedRevision || !$('profile').value;
  $('launch').title=unsaved?'Speichere zuerst deinen Entwurf.':$('profile').value?'Gespeicherte Szene im eigenen Tab spielen.':'Für diese Szene ist kein direkter Einstieg verfügbar.';
  $('boardHint').textContent=unsaved?'Speichere deine Änderung, um sie im Spiel zu sehen.':
    bench?.entry&&!$('profile').value?'Diese Szene hat keinen direkten Spieleinstieg.':'Objekt im Bild auswählen, um es zu bearbeiten.';
  $('enter').disabled = $('launch').disabled || !['active','idle'].includes(preview.state);
  $('refreshPreview').disabled = $('resetPreview').disabled = busy || preview.state !== 'active' || !project?.savedRevision;
  $('statusPreview').disabled = busy || !preview.channel;
  $('previewState').textContent = [labelOf(preview.state), preview.context?.chapter, preview.context?.scene].filter(Boolean).join(' · ');
  $('runningRevision').textContent = preview.running ?? '–';
  $('runningLabel').textContent = preview.state === 'disconnected' ? 'Zuletzt bestätigt' : 'Laufende Fassung';
  $('check').disabled = $('reload').disabled = $('editor').disabled = busy || !draft;
  $('accept').disabled = busy;
  $('up').disabled = busy || !folder;
  if ($('editor').value !== (draft?.text ?? '')) $('editor').value = draft?.text ?? '';
  $('conflictBar').hidden = $('comparison').hidden = !draft?.external;
  if (draft?.external) {
    $('original').textContent = draft.base.text;
    $('external').textContent = draft.external.text;
  }
  authoring.form(draft, busy, editText);
  bench?.render();
  $('textRows').inert=busy;
  for(const id of ['posX','posY'])$(id).disabled=busy||!!project?.readOnly||!!draft?.external;
}

async function run(action,description='Bitte warten …') {
  if (busy) return;
  busy = true;task=description;
  $('message').textContent = '';$('message').dataset.tone='';
  render();
  try { await action(); }
  catch (error) {
    const message=error.code==='CONFLICT'?'Die Datei wurde inzwischen geändert. Dein Entwurf ist erhalten.':
      error.code==='EXPORT_EXISTS'?'Dieser Ordner existiert schon oder ist nicht beschreibbar. Wähle einen neuen Namen.':
      error.report?'Die Prüfung hat ein Problem gefunden. Öffne „Projekt → Prüfbericht“ für die betroffene Datei.':error.message;
    $('message').dataset.tone='error';$('message').textContent=message;
    if($('exportDialog').open)$('exportResult').textContent=message;
    if (error.report) showReport(error.report, 'Entwurf');
  } finally { busy = false; render(); }
}

const backStack=[];
const canDiscard = () => !draft?.dirty || window.confirm('Ungespeicherte Änderungen an „'+draft.base.path+'“ verwerfen? Mit „Abbrechen“ bleibst du im Entwurf.');
async function openFile(path,remember=true) {
    if (canDiscard()) {
    const next=new Draft(await api('document',path));
    if(remember && draft && draft.base.path!==path){backStack.push(draft.base.path);if(backStack.length>40)backStack.shift();}
    draft = next;clearEdits();
    $('editor').readOnly=!!authoring.info?.readOnly;
    if([...$('definitions').options].some(o=>o.value===path))$('definitions').value=path;
    production.follow(path);
    const ref=authoring.info?.definitions?.find(d=>d.file===path)?.ref;
    $('validationScope').value=/^(chapter|scene):/.test(ref??'')?ref:'';
    showReport(authoring.info?.report);
    if(path==='manifest.json'&&authoring.info?.schemaSets){
      try{
        const m=JSON.parse(next.text);
        if(!authoring.info.schemaSets.includes(m.schemaSet))$('message').textContent=`Schema ${m.schemaSet} wird nicht unterstützt. Installiert: ${authoring.info.schemaSets.join(', ')}.`;
      }catch{/* malformed input remains visible for repair */}
    }
    return true;
  }
  return false;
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
  if(!draft)return;
  const disk = await api('document', draft.base.path);
  const changed = disk.revision !== (draft.external ?? draft.base).revision;
  draft.observe(disk);
  if(changed&&!draft.dirty)clearEdits();
  if (changed && authoring.info?.mode === 'project') await inspectProject();
};
let editSequence=0;
const editText = (text,record=true) => {
  if(!draft||draft.text===text||busy||authoring.info?.readOnly)return;
  if(record){
    const el=document.activeElement,now=performance.now();
    if(!undo.length||!el?.matches('input,textarea')||el!==lastInput||now-lastTime>750){
      undo.push(draft.text);if(undo.length>50)undo.shift();
    }
    lastInput=el;lastTime=now;redo.length=0;
  }
  draft.text = text;
  const seq=++editSequence, current=draft;
  if (authoring.info?.mode==='project') setTimeout(async()=>{
    if (seq!==editSequence||current!==draft||busy||!draft.dirty||!$('liveChecks').checked) return;
    const report=await liveDraft(current,authoring.info).catch(e=>({profile:'development',status:'failed',diagnostics:[{code:e.code??'VALIDATION',message:e.message}]}));
    if(seq===editSequence&&current===draft&&!busy) showReport(report,'Entwurf');
  },600);
  if (authoring.info?.mode === 'project') $('validation').textContent = 'Entwurf noch nicht geprüft.';
  render();
};
$('editor').oninput = event => editText(event.target.value);
$('validate').onclick = () => run(async () => showReport((await checkDraft(draft,authoring.info,$('validationProfile').value,$('validationScope').value)).report, draft?`Entwurf: ${draft.base.path}`:'Gespeichertes Projekt'),'Wird geprüft …');
$('openDefinition').onclick = () => run(() => openFile($('definitions').value));
$('backDefinition').onclick=()=>run(async()=>{if(backStack.length)await openFile(backStack.pop(),false);});
$('save').onclick = () => {
  if(!draft?.dirty&&bench.view==='media'){if($('importFile').files.length)$('replaceAsset').click();else if(production.noteDirty)$('saveNotes').click();return;}
  run(async () => {
  try {
    const saved = await saveDraft(draft,authoring.info);
    draft = new Draft(saved);clearEdits();
    if(saved.packageRevision!==authoring.info.savedRevision)await inspectProject(saved.report);
    await notifySaved();
    $('message').textContent = saved.warning ?? 'In der Arbeitskopie gespeichert.';
  } catch (error) {
    if (error.code === 'CONFLICT') {
      try { await check(); } catch { /* Missing/unreadable file: keep draft and original save diagnostic. */ }
    }
    throw error;
  }
  },'Wird gespeichert …');
};
$('menuSave').onclick=()=>$('save').click();
const travel=(from,to)=>{if(!draft||!from.length||busy)return;to.push(draft.text);editText(from.pop(),false);lastInput=null;};
$('undoEdit').onclick=()=>travel(undo,redo);$('redoEdit').onclick=()=>travel(redo,undo);
document.addEventListener('keydown',e=>{
  if(!(e.ctrlKey||e.metaKey)||e.altKey||document.querySelector('dialog[open]'))return;
  if(e.key.toLowerCase()==='s'){e.preventDefault();$('save').click();}
  if(e.key.toLowerCase()==='z'&&!e.target.closest('input,textarea,[contenteditable=true]')){e.preventDefault();$(e.shiftKey?'redoEdit':'undoEdit').click();}
});
$('accept').onclick = () => {
  draft.acceptDiskBase();
  $('message').textContent = 'Dein Entwurf bleibt erhalten. Speichere ihn, um die verglichene Fassung zu ersetzen.';
  render();
};
$('reload').onclick = () => run(() => openFile(draft.base.path));
$('check').onclick = () => run(check);
async function inspectProject(verified) {
  const project = await inspect(verified);
  $('project').textContent = project.name;
  await updateProject(project);
}
$('rescan').onclick = () => run(async () => {
  if(draft){const disk=await api('document',draft.base.path);if(disk.revision!==draft.base.revision&&!draft.dirty)clearEdits();draft.observe(disk);}
  await inspectProject(); await browse(folder);
});
$('up').onclick = () => run(() => browse(folder.split('/').slice(0, -1).join('/')));
window.addEventListener('focus', () => { if (draft) run(check); });
window.addEventListener('beforeunload', event => {
  if (draft?.dirty||$('importFile').files.length||production.noteDirty||bench?.story.formDirty) { event.preventDefault(); event.returnValue = ''; }
});
const ctx = () => JSON.parse($('profile').value);
async function notifySaved() {
  const revision=authoring.info?.savedRevision;
  if (!revision || !preview.running || preview.running===revision) return;
  if (!$('autoRefresh').checked || preview.state!=='active' || preview.pending) {
    $('previewDiagnostic').textContent='Eine neue Fassung ist gespeichert. Aktualisiere die Szene.';return;
  }
  try {await preview.change('refresh',revision);$('previewDiagnostic').textContent='Die Vorschau zeigt die neue Fassung.';}
  catch(e){$('previewDiagnostic').textContent=e.diagnostic?diagnosticText(e.diagnostic):e.message;}
}
const previewAction = action => run(async () => {
  try {
    const reply = await action();
    $('previewDiagnostic').textContent = `Von der Vorschau bestätigt: ${reply.operation}.`;
  } catch (e) {
    $('message').dataset.tone='error';$('message').textContent=$('previewDiagnostic').textContent = e.diagnostic ? diagnosticText(e.diagnostic) : e.message;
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
bench=new Workbench({
  run,open:openFile,draft:()=>draft,edit:editText,production,
  clean:()=>{
    if(draft?.dirty||draft?.external||$('importFile').files.length||production.noteDirty)
      throw Error('Speichere oder kläre zuerst den geöffneten Entwurf.');
    if(!authoring.info?.savedRevision||authoring.info.readOnly)throw Error('Das Projekt ist nicht bearbeitbar.');
  },
  storyChanged:async target=>{
    if(draft)draft.observe(await api('document',draft.base.path));
    clearEdits();await inspectProject();await bench.followStory(target);await notifySaved();
  }
});
reviewPanel({run,refresh:async()=>{if(draft&&!draft.dirty){try{draft=new Draft(await api('document',draft.base.path));}catch{draft=null;}clearEdits();}await inspectProject();await browse(folder);await notifySaved();},project:()=>authoring.info,draft:()=>draft});
window.addEventListener('studio-diagnostic',event=>run(async()=>{
  const {file,pointer}=event.detail;
  if(draft?.base.path!==file&&!await openFile(file))return;
  bench.showTool('filesTool');render();if(!pointer)return;
  const choice=[...$('property').options].find(o=>o.text===pointer);
  if(choice){$('property').value=choice.value;$('property').dispatchEvent(new Event('change'));$('property').focus();}
}));
run(async () => { await inspectProject(); await browse(''); });
