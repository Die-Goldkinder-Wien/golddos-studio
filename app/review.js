import {api,prepare,validate,accept} from './workflow.js';
import {download} from './production.js';
import {showReport} from './authoring.js';
import {labelOf} from './display.js';
const $=id=>document.getElementById(id);

/** External/AI proposals, manually composed batches and reversions have one review path. */
export function reviewPanel({run,refresh,project,draft}) {
  let pending=null;
  const reset=()=>{pending=null;$('proposalReview').textContent='';$('acceptProposal').disabled=true;};
  async function review(edits, candidate) {
    reset();
    if (draft()?.dirty) throw Error('Speichere oder verwirf zuerst den geöffneten Entwurf.');
    if (project()?.readOnly) throw Error('Das Projekt ist mit dieser Engine schreibgeschützt.');
    const c=candidate??await prepare(edits);
    const report=await validate(c);
    showReport(report,'Änderungsvorschlag');
    const rows=[];
    for (const e of edits) {
      const disk=await api('fingerprint',e.path);
      let before='(neue Datei)';
      if (disk.revision) {
        try { before=(await api('document',e.path)).text; } catch {before=`(binary ${disk.revision})`;}
      }
      rows.push(`${e.path}\nVorher:\n${before}\nNachher:\n${e.delete?'(löschen)':e.text??`(wiederherstellen: ${e.blob})`}`);
    }
    $('proposalReview').textContent=rows.join('\n\n');
    if (!c.project || report.status==='passed') {pending=c;$('acceptProposal').disabled=false;}
  }
  async function fileChange(action) {
    const active=draft(),target=$('newPath').value.trim(),info=project();
    if(action!=='new'&&!active)throw Error('Öffne zuerst die Quelldatei.');
    if(active?.dirty)throw Error('Speichere oder verwirf zuerst den geöffneten Entwurf.');
    let edits;
    if(action==='new') edits=[{path:target,base:null,text:$('newText').value}];
    else {
      const {path,revision,text}=active.base;
      if(path==='manifest.json')throw Error('Das Manifest muss im Projektstamm bleiben.');
      edits=[{path,base:revision,delete:true}];
      if(action==='move'){
        edits.unshift({path:target,base:null,text});
        if(info.candidate){
          const disk=await api('document','manifest.json'),m=JSON.parse(disk.text);
          const replace=v=>v===path?target:v;
          for(const k of Object.keys(m.definitions))m.definitions[k]=replace(m.definitions[k]);
          for(const k of Object.keys(m.locales.files))m.locales.files[k]=replace(m.locales.files[k]);
          m.assetRegistry=replace(m.assetRegistry);if(m.notices)m.notices=m.notices.map(replace);
          if(JSON.stringify(m)!==JSON.stringify(JSON.parse(disk.text)))edits.push({path:'manifest.json',base:disk.revision,text:JSON.stringify(m,null,2)+'\n'});
        }
      }
    }
    $('proposal').value=JSON.stringify({changes:edits},null,2);await review(edits);
  }
  for(const [id,action] of [['newFile','new'],['moveFile','move'],['deleteFile','delete']])$(id).onclick=()=>run(()=>fileChange(action));
  $('proposal').oninput=reset;
  $('migrateSchema').onclick=()=>run(async()=>{
    const m=await api('document','manifest.json'), source=JSON.parse(m.text);
    const {loadContracts,schemaSets}=await import('./web/contracts/validate.js'),target=$('targetSchema').value.trim();
    if(!schemaSets.includes(target))throw Error(`Installierte Schemaversionen: ${schemaSets.join(', ')}`);
    const {catalogue}=await loadContracts(target);
    source.schemaSet=target;source.requires={...source.requires,major:catalogue.engineApi.major,minMinor:catalogue.engineApi.minor};
    const edits=[{path:'manifest.json',base:m.revision,text:JSON.stringify(source,null,2)+'\n'}];
    $('proposal').value=JSON.stringify({changes:edits},null,2);await review(edits);
  });
  $('proposalFile').onchange=()=>run(async()=>{reset();$('proposal').value=await $('proposalFile').files[0].text();});
  $('reviewProposal').onclick=()=>run(async()=>{
    const input=JSON.parse($('proposal').value), edits=input.changes;
    if (!Array.isArray(edits)||!edits.length||edits.some(e=>!e.path || !Object.hasOwn(e,'base') || !(typeof e.text==='string'||e.delete===true))) throw Error('Jede Änderung benötigt path, base und text (oder delete:true).');
    await review(edits.map(({path,base,text,delete:del})=>({path,base,...(del?{delete:true}:{text})})));
  });
  $('acceptProposal').onclick=()=>run(async()=>{
    if (!pending || draft()?.dirty) throw Error('Prüfe zuerst den Vorschlag.');
    await accept(pending);reset();await refresh();$('message').textContent='Geprüfte Änderungen gespeichert.';
  });
  $('history').onclick=()=>run(async()=>{
    const rows=await api('history');$('revisions').replaceChildren(...rows.map(r=>new Option(`${new Date(r.time*1000).toLocaleString()} · ${r.paths.join(', ')}`,r.id)));
  });
  $('restore').onclick=()=>run(async()=>{
    if (!$('revisions').value) throw Error('Wähle eine Änderung aus dem Verlauf.');
    const c=await api('revert','',{id:$('revisions').value});await review(c.changes,c);
  });
  $('projectContext').onclick=()=>download('authoring-context.json',{revision:project().savedRevision??null,manifest:project().candidate?.manifest,
    definitions:project().definitions,capabilities:project().capabilities,assets:project().assets,schema:new URL(`./web/contracts/${project().schemaSet}/schema.json`,import.meta.url).href});
  $('recordReview').onclick=()=>run(async()=>{
    const info=project();if (!info.savedRevision) throw Error('Ein gültiger gespeicherter Projektstand fehlt.');
    const m=await api('metadata'), scope=$('validationScope').value||'project';
    const reviews={...m.data.$reviews,[scope]:{revision:info.savedRevision,stage:$('reviewStage').value,notes:$('reviewComment').value}};
    await api('metadata','',{revision:m.revision,data:{...m.data,$reviews:reviews}});await readiness();
  });
  async function readiness() {
    const info=project(); if (!info?.savedRevision) { $('readiness').textContent='Ein gültiger gespeicherter Projektstand fehlt.';return; }
    const m=await api('metadata'),scope=$('validationScope').value||'project', r=m.data.$reviews?.[scope], pol=m.data.$policy??{};
    $('requireEditorial').checked=!!pol.editorial;$('requireArt').checked=!!pol.art;$('requireTests').checked=!!pol.tests;
    const assets=info.assets.filter(a=>scope==='project'||a.uses.some(u=>u.scene===scope||u.chapters.includes(scope)));
    const outstanding=assets.filter(a=>a.requirement==='required' && (a.availability!=='available'||m.data[a.id]?.status!=='approved'||m.data[a.id]?.assignmentRevision!==a.assignmentRevision));
    const evidence=m.data.$tests?.revision===info.savedRevision?m.data.$tests.status:'pending';
    const stage=[...$('reviewStage').options].find(o=>o.value===r?.stage)?.text;
    $('readiness').textContent=`${scope==='project'?'Gesamtes Projekt':scope} · ${r?.revision===info.savedRevision?stage:'Freigabe offen'} · Spielszenarien: ${labelOf(evidence)} · ${outstanding.length} benötigte Medien ohne Datei oder Freigabe. ${r?.notes??''}`;
  }
  $('checkReadiness').onclick=()=>run(readiness);
  let scenarioBase;
  $('readScenarios').onclick=()=>run(async()=>{
    const m=await api('metadata');scenarioBase=JSON.stringify(m.data.$scenarios??[]);
    $('scenarioDefs').value=JSON.stringify(m.data.$scenarios??[],null,2);
  });
  $('saveScenarios').onclick=()=>run(async()=>{
    const m=await api('metadata'),list=JSON.parse($('scenarioDefs').value);
    if(!Array.isArray(list)||list.some(s=>!s.name||!s.chapter||!s.profile||!s.steps?.length))throw Error('Jedes Szenario benötigt Name, Kapitel, Profil und Schritte.');
    if(JSON.stringify(m.data.$scenarios??[])!==scenarioBase)throw Error('Lade vor dem Ersetzen die aktuellen Szenarien.');
    await api('metadata','',{revision:m.revision,data:{...m.data,$scenarios:list,$tests:null}});
    scenarioBase=JSON.stringify(list);
  });
  $('playScenarios').onclick=()=>{const r=project()?.savedRevision;if(r)window.open(`./scenario.html?revision=${r}`,'_blank','noopener');};
  $('savePolicy').onclick=()=>run(async()=>{
    const m=await api('metadata');await api('metadata','',{revision:m.revision,data:{...m.data,$policy:{editorial:$('requireEditorial').checked,art:$('requireArt').checked,tests:$('requireTests').checked}}});await readiness();
  });
  $('gitStatus').onclick=()=>run(async()=>{$('gitInfo').textContent=(await api('git-status')).status;});
  return reset;
}
