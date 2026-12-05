import {t, present, setUiLanguage, uiLanguage, problem, errorText} from './i18n.js';
import { Draft } from './draft.js';
import { Authoring, showReport } from './authoring.js';
import {diagnosticText} from './diagnostics.js';
import { Preview } from './preview.js';
import { Production } from './production.js';
import { api, inspect, checkDraft, liveDraft, saveDraft } from './workflow.js';
import {reviewPanel} from './review.js';
import {Workbench} from './workbench.js';
import {labelOf} from './display.js';
import {WorkspaceHistory} from './workspace-history.js';
import {onMenuChoice} from './menus.js';
import {syncPreferences} from './preferences.js';

const $ = id => document.getElementById(id);
let folder = '', draft = null, busy = false, bench, routes, task='';
const undo=[],redo=[];
let lastInput=null,lastTime=0,editOwner=null;
const clearEdits=()=>{undo.length=redo.length=0;lastInput=editOwner=null;};
const localDraft=()=>{
  if(bench?.view==='chapters')return bench.chapters.localDraft;
  if(bench?.view==='game-settings')return bench.settings.draft;
  // Keep the scenery draft across section changes. As for scene instances,
  // resolve pending edits to one document before editing a different one.
  const scenery=bench?.sceneryDraft;
  return scenery&&(scenery.dirty||(bench.sceneTab==='canvas'&&!draft?.dirty&&!draft?.external))?scenery:null;
};
const activeDraft=()=>localDraft()??draft;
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
  for(const button of $('uiLanguage').querySelectorAll('button'))button.disabled=busy;
  $('path').textContent = draft?.base.path ?? t('common.noFile');
  const project = authoring.info;
  const file=!!$('importFile').files.length,mediaPending=file||production.noteDirty;
  for(const id of ['storyKinds','textLanguages','sceneObjects','objectArt','assetGrid','mediaTypes'])$(id).inert=busy;
  const mediaSave=bench?.view==='media'&&mediaPending&&!draft?.dirty;
  const buffer=activeDraft(),unsaved=buffer?.dirty||mediaPending;
  $('editHit').hidden=!project?.hitAreas;
  for(const id of ['createScene','appearanceAction','editHit','promoteObject','promoteProp']){
    $(id).disabled=busy||!!unsaved||!!draft?.external||!project?.savedRevision;
    $(id).title=unsaved?t('common.saveDraftFirst'):'';
  }
  $('storyRecord').inert=$('storyList').inert=busy;
  $('state').textContent = busy?task:draft?.external?t('shell.fileChanged'):buffer?.dirty?t('shell.unsavedDraft'):mediaPending?t('shell.unsavedMedia'):project?.readOnly?t('shell.readOnly'):project?t('common.saved'):t('common.opening');
  $('state').dataset.tone=busy?'busy':draft?.external?'error':unsaved?'dirty':!project||project.readOnly?'neutral':'saved';
  $('replaceAsset').disabled=busy||!file||!!draft?.dirty||!production.current();
  $('importFile').disabled=busy||!!draft?.dirty||!!project?.readOnly||production.noteDirty;
  for(const id of ['assetName','assetNotes','reviewStatus'])$(id).disabled=busy||file||!!draft?.dirty;
  $('saveNotes').disabled=busy||!production.noteDirty||!project?.savedRevision||!!$('notesProblem').textContent;
  if(mediaPending&&production.matches){$('previousAssets').disabled=$('nextAssets').disabled=true;}
  else if(production.matches){$('previousAssets').disabled=!production.page;$('nextAssets').disabled=(production.page+1)*50>=production.matches.length;}
  for(const id of ['variant','scope','assetSearch','assetType','assetSort','requirement','availability','productionFilter','sharedOnly','rescan'])$(id).disabled=busy||mediaPending;
  if(localDraft()?.dirty)$('rescan').disabled=true;
  $('mediaTypes').inert=!!mediaPending||busy;
  $('applyProperty').disabled=busy||!!project?.readOnly;
  $('save').disabled = $('menuSave').disabled=busy||(!buffer?.dirty&&!mediaSave)||!!draft?.external||!!project?.readOnly;
  $('undoEdit').disabled=busy||editOwner!==buffer||!undo.length;$('redoEdit').disabled=busy||editOwner!==buffer||!redo.length;
  $('exportDirty').hidden=!unsaved;
  $('exportPackage').disabled=busy||!!unsaved||!project?.exportDirectory||!project?.savedRevision;
  $('editor').readOnly = !!project?.readOnly;
  $('validate').disabled = busy || project?.mode !== 'project';
  $('openDefinition').disabled = busy || !$('definitions').value;
  const sceneTestHint=unsaved?t('common.saveDraftFirst'):!project?.savedRevision?t('scene.noSavedRevision'):
    !$('profile').value?t('scene.noEntry'):'';
  $('launch').disabled=busy||!!sceneTestHint;
  $('scenePlayHint').textContent=sceneTestHint;
  $('scenePlayHint').hidden=!sceneTestHint;
  $('sceneTestControl').tabIndex=sceneTestHint?0:-1;
  $('testChapter').disabled=busy||!!unsaved||!!draft?.external||bench?.view!=='chapters'||!bench.chapters.entry;
  $('testChapter').title=unsaved?t('common.saveDraftFirst'):'';
  $('launch').title=$('launch').disabled?'':t('scene.playSaved');
  $('boardHint').textContent=unsaved?t('scene.saveToPlay'):
    bench?.entry&&!$('profile').value?t('scene.noEntry'):t('scene.selectToEdit');
  $('enter').disabled = $('launch').disabled || !['active','idle'].includes(preview.state);
  $('refreshPreview').disabled = $('resetPreview').disabled = busy || preview.state !== 'active' || !project?.savedRevision;
  $('statusPreview').disabled = busy || !preview.channel;
  $('previewState').textContent = [labelOf(preview.state), preview.context?.chapter, preview.context?.scene].filter(Boolean).join(' · ');
  $('runningRevision').textContent = preview.running ?? '–';
  $('runningLabel').textContent = preview.state === 'disconnected' ? t('preview.confirmed') : t('preview.running');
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
  bench?.render(busy);
  $('textRows').inert=busy;
}

async function run(action,description=t('shell.wait'),{keepNotice=false}={}) {
  if (busy) return;
  busy = true;task=description;
  if (!keepNotice) { $('message').textContent=''; $('message').dataset.tone=''; }
  render();
  try { await action(); }
  catch (error) {
    const issue=localDraft()?.dirty&&error.report?.diagnostics?.find(d=>d.severity==='error');
    const message=()=>error.code==='CONFLICT'?t('shell.conflict'):
      error.code==='EXPORT_EXISTS'?t('export.exists'):
      issue?t('story.rejected',{detail:diagnosticText(issue)}):
      error.report?t('shell.validationFailed'):errorText(error);
    $('message').dataset.tone='error';present($('message'),message);
    if($('exportDialog').open)present($('exportResult'),message);
    if (error.report) showReport(error.report, () => t('common.draft'));
  } finally { busy = false; render(); routes?.idle(); }
}

const backStack=[];
const canDiscard = () => !draft?.dirty || window.confirm(t('shell.discardDraft',{path:draft.base.path}));
const fileAction = action => run(async()=>{if(await action()!==false)routes.record();});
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
        if(!authoring.info.schemaSets.includes(m.schemaSet))present($('message'),()=>t('shell.unsupportedSchema',{schema:m.schemaSet,installed:authoring.info.schemaSets.join(', ')}));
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
    button.onclick = () => fileAction(() => entry.kind === 'directory' ? browse(file) : openFile(file));
    item.append(button);
    return item;
  }));
}
const files={
  location:()=>({folder:folder||undefined,file:draft?.base.path}),
  close:()=>{draft=null;clearEdits();},
  async restore(target){
    if(target.file!==draft?.base.path){
      if(draft?.external)throw problem('shell.resolveDraft');
      if(target.file){
        try {if(!await openFile(target.file,false))return false;}
        catch(error){if(error.code!=='NOT_FOUND')throw error;this.close();}
      }else{
        if(!canDiscard())return false;
        this.close();
      }
    }
    if((target.folder??'')!==folder){
      try {await browse(target.folder??'');}
      catch(error){if(error.code!=='NOT_DIRECTORY')throw error;await browse('');}
    }
    return true;
  }
};
const check = async () => {
  if(!draft)return;
  const disk = await api('document', draft.base.path);
  const changed = disk.revision !== (draft.external ?? draft.base).revision;
  draft.observe(disk);
  if(changed&&!draft.dirty)clearEdits();
  if (changed && authoring.info?.mode === 'project') await inspectProject();
};
let editSequence=0;
const editText = (text,record=true,buffer=draft) => {
  if(!buffer||buffer!==activeDraft()||buffer.text===text||busy||authoring.info?.readOnly)return;
  if(editOwner!==buffer){clearEdits();editOwner=buffer;}
  if(record){
    const el=document.activeElement,now=performance.now();
    if(!undo.length||!el?.matches('input,textarea')||el!==lastInput||now-lastTime>750){
      undo.push(buffer.text);if(undo.length>50)undo.shift();
    }
    lastInput=el;lastTime=now;redo.length=0;
  }
  buffer.text = text;
  if(buffer!==draft){render();return;}
  const seq=++editSequence, current=draft;
  if (authoring.info?.mode==='project') setTimeout(async()=>{
    if (seq!==editSequence||current!==draft||busy||!draft.dirty||!$('liveChecks').checked) return;
    const report=await liveDraft(current,authoring.info).catch(e=>({profile:'development',status:'failed',diagnostics:[{code:e.code??'VALIDATION',message:e.message}]}));
    if(seq===editSequence&&current===draft&&!busy) showReport(report,()=>t('common.draft'));
  },600);
  if (authoring.info?.mode === 'project') present($('validation'),()=>t('validation.draftPending'));
  render();
};
$('editor').oninput = event => editText(event.target.value);
$('validate').onclick = () => run(async () => {
  const path=draft?.base.path;
  const {report}=await checkDraft(draft,authoring.info,$('validationProfile').value,$('validationScope').value);
  showReport(report,path?()=>t('validation.draftFile',{path}):undefined);
},t('common.checking'));
$('openDefinition').onclick = () => fileAction(() => openFile($('definitions').value));
$('backDefinition').onclick=()=>fileAction(async()=>{if(backStack.length&&await openFile(backStack.at(-1),false))backStack.pop();});
$('save').onclick = () => {
  const local=localDraft();
  if(local?.dirty){
    run(async()=>{
      const route=bench.route(),saved=await local.save();
      await bench.story.changed({...route,...saved},false);
      present($('message'),()=>t('story.saved'));
    },t('shell.saving'));return;
  }
  if(!draft?.dirty&&bench.view==='media'){if($('importFile').files.length)$('replaceAsset').click();else if(production.noteDirty)$('saveNotes').click();return;}
  run(async () => {
  try {
    const saved = await saveDraft(draft,authoring.info);
    draft = new Draft(saved);clearEdits();
    if(saved.packageRevision!==authoring.info.savedRevision)await inspectProject(saved.report);
    await notifySaved();
    present($('message'),()=>saved.warning ?? t('shell.savedInCopy'));
  } catch (error) {
    if (error.code === 'CONFLICT') {
      try { await check(); } catch { /* Missing/unreadable file: keep draft and original save diagnostic. */ }
    }
    throw error;
  }
  },t('shell.saving'));
};
$('menuSave').onclick=()=>$('save').click();
const travel=(from,to)=>{const d=activeDraft();if(!d||editOwner!==d||!from.length||busy)return;to.push(d.text);editText(from.pop(),false,d);lastInput=null;};
$('undoEdit').onclick=()=>travel(undo,redo);$('redoEdit').onclick=()=>travel(redo,undo);
document.addEventListener('keydown',e=>{
  if(!(e.ctrlKey||e.metaKey)||e.altKey||document.querySelector('dialog[open]'))return;
  if(e.key.toLowerCase()==='s'){e.preventDefault();$('save').click();}
  if(e.key.toLowerCase()==='z'&&!e.target.closest('input,textarea,[contenteditable=true]')){e.preventDefault();$(e.shiftKey?'redoEdit':'undoEdit').click();}
});
$('accept').onclick = () => {
  draft.acceptDiskBase();
  present($('message'),()=>t('shell.draftRetained'));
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
$('up').onclick = () => fileAction(() => browse(folder.split('/').slice(0, -1).join('/')));
window.addEventListener('focus', () => { if (draft) run(check); });
window.addEventListener('beforeunload', event => {
  if (activeDraft()?.dirty||$('importFile').files.length||production.noteDirty||bench?.story.formDirty) { event.preventDefault(); event.returnValue = ''; }
});
const ctx = () => JSON.parse($('profile').value);
async function notifySaved() {
  const revision=authoring.info?.savedRevision;
  if (!revision || !preview.running || preview.running===revision) return;
  if (!$('autoRefresh').checked || preview.state!=='active' || preview.pending) {
    present($('previewDiagnostic'),()=>t('preview.newRevision'));return;
  }
  try {await preview.change('refresh',revision);present($('previewDiagnostic'),()=>t('preview.refreshed'));}
  catch(e){present($('previewDiagnostic'),()=>e.diagnostic?diagnosticText(e.diagnostic):errorText(e));}
}
const previewAction = action => run(async () => {
  try {
    const reply = await action();
    present($('previewDiagnostic'),()=>t('preview.reply',{operation:reply.operation}));
  } catch (e) {
    const describe=()=>e.diagnostic?diagnosticText(e.diagnostic):errorText(e);
    $('message').dataset.tone='error';present($('message'),describe);present($('previewDiagnostic'),describe);
  }
});
$('launch').onclick = () => previewAction(() => preview.open(authoring.info, ctx()));
$('testChapter').onclick=()=>previewAction(()=>preview.open(authoring.info,bench.chapters.entry));
const testProfile=(chapter,profile)=>previewAction(()=>{
  // Resolve the exact registered profile against the revision we are about to
  // open, independently of any form draft or selection in the scene editor.
  const project=authoring.info,context=project.contexts.find(c=>c.chapter===chapter&&c.profile===profile);
  if(!context)throw problem('story.rescan');
  return preview.open(project,{chapter,profile,scene:context.scene});
});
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
  run,open:openFile,draft:()=>draft,edit:editText,production,files,navigated:push=>routes?.record(push),
  testProfile,
  clean:()=>{
    if(activeDraft()?.dirty||draft?.external||$('importFile').files.length||production.noteDirty)
      throw problem('shell.resolveDraft');
    if(!authoring.info?.savedRevision||authoring.info.readOnly)throw problem('shell.notEditable');
  },
  storyChanged:async (target,push=true)=>{
    if(draft)draft.observe(await api('document',draft.base.path));
    clearEdits();await inspectProject();if(await bench.followStory(target))routes.record(push);await notifySaved();
  }
});
routes=new WorkspaceHistory(bench,run,()=>busy);
onMenuChoice($('uiLanguage'),button=>{
  const language=button.value;
  if (!language || language===uiLanguage) return;
  run(async () => {
    try { await setUiLanguage(language); }
    catch { throw problem('common.languageError'); }
    syncPreferences();bench.relabel();
  },t('shell.wait'),{keepNotice:true});
});
reviewPanel({run,refresh:async()=>{if(draft&&!draft.dirty){try{draft=new Draft(await api('document',draft.base.path));}catch{draft=null;}clearEdits();}await inspectProject();await browse(folder);await notifySaved();},project:()=>authoring.info,draft:()=>draft});
window.addEventListener('studio-diagnostic',event=>run(async()=>{
  const {file,pointer}=event.detail;
  bench.checkSceneryDraft('tools');
  if(bench.view==='chapters'&&!bench.chapters.canLeave({view:'tools'}))return;
  if(bench.view==='game-settings'&&!bench.settings.canLeave('tools'))return;
  if(bench.view==='media'&&!production.leaveFile())return;
  if(draft?.base.path!==file&&!await openFile(file))return;
  bench.showTool('filesTool');routes.record();render();if(!pointer)return;
  const choice=[...$('property').options].find(o=>o.text===pointer);
  if(choice){$('property').value=choice.value;$('property').dispatchEvent(new Event('change'));$('property').focus();}
}));
run(async () => {
  await inspectProject(); await browse('');
  await routes.start();
});
