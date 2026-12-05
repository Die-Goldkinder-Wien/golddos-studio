import {t, present, uiLanguage, problem} from './i18n.js';
import {api,prepare,validate,accept} from './workflow.js';
import {download} from './production.js';
import {showReport} from './authoring.js';
import {labelOf,option} from './display.js';
const $=id=>document.getElementById(id);

/** External/AI proposals, manually composed batches and reversions have one review path. */
export function reviewPanel({run,refresh,project,draft}) {
  let pending=null;
  const reset=()=>{pending=null;$('proposalReview').textContent='';$('acceptProposal').disabled=true;};
  async function review(edits, candidate) {
    reset();
    if (draft()?.dirty) throw problem('review.resolveDraft');
    if (project()?.readOnly) throw problem('review.readOnly');
    const c=candidate??await prepare(edits);
    const report=await validate(c);
    showReport(report,()=>t('review.proposal'));
    const rows=[];
    for (const e of edits) {
      const disk=await api('fingerprint',e.path);
      let original;
      if (disk.revision) {
        try { original=(await api('document',e.path)).text; } catch { /* binary file */ }
      }
      rows.push(()=>t('review.diff',{
        path:e.path,
        before:original??(disk.revision?t('review.binary',{revision:disk.revision}):t('review.new')),
        after:e.delete?t('review.delete'):e.text??t('review.restoreBlob',{blob:e.blob})
      }));
    }
    present($('proposalReview'),()=>rows.map(row=>row()).join('\n\n'));
    if (!c.project || report.status==='passed') {pending=c;$('acceptProposal').disabled=false;}
  }
  async function fileChange(action) {
    const active=draft(),target=$('newPath').value.trim(),info=project();
    if(action!=='new'&&!active)throw problem('review.openSource');
    if(active?.dirty)throw problem('review.resolveDraft');
    let edits;
    if(action==='new') edits=[{path:target,base:null,text:$('newText').value}];
    else {
      const {path,revision,text}=active.base;
      if(path==='manifest.json')throw problem('review.manifestRoot');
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
    if(!schemaSets.includes(target))throw problem('review.installedSchemas',{schemas:schemaSets.join(', ')});
    const {catalogue}=await loadContracts(target);
    source.schemaSet=target;source.requires={...source.requires,major:catalogue.engineApi.major,minMinor:catalogue.engineApi.minor};
    const edits=[{path:'manifest.json',base:m.revision,text:JSON.stringify(source,null,2)+'\n'}];
    $('proposal').value=JSON.stringify({changes:edits},null,2);await review(edits);
  });
  $('proposalFile').onchange=()=>run(async()=>{reset();$('proposal').value=await $('proposalFile').files[0].text();});
  $('reviewProposal').onclick=()=>run(async()=>{
    const input=JSON.parse($('proposal').value), edits=input.changes;
    if (!Array.isArray(edits)||!edits.length||edits.some(e=>!e.path || !Object.hasOwn(e,'base') || !(typeof e.text==='string'||e.delete===true))) throw problem('review.invalidProposal');
    await review(edits.map(({path,base,text,delete:del})=>({path,base,...(del?{delete:true}:{text})})));
  });
  $('acceptProposal').onclick=()=>run(async()=>{
    if (!pending || draft()?.dirty) throw problem('review.checkFirst');
    await accept(pending);reset();await refresh();present($('message'),()=>t('review.saved'));
  });
  $('history').onclick=()=>run(async()=>{
    const rows=await api('history');$('revisions').replaceChildren(...rows.map(r=>option(()=>`${new Date(r.time*1000).toLocaleString(uiLanguage)} · ${r.paths.join(', ')}`,r.id)));
  });
  $('restore').onclick=()=>run(async()=>{
    if (!$('revisions').value) throw problem('review.selectHistory');
    const c=await api('revert','',{id:$('revisions').value});await review(c.changes,c);
  });
  $('projectContext').onclick=()=>download('authoring-context.json',{revision:project().savedRevision??null,manifest:project().candidate?.manifest,
    definitions:project().definitions,capabilities:project().capabilities,assets:project().assets,schema:new URL(`./web/contracts/${project().schemaSet}/schema.json`,import.meta.url).href});
  $('recordReview').onclick=()=>run(async()=>{
    const info=project();if (!info.savedRevision) throw problem('review.noRevision');
    const m=await api('metadata'), scope=$('validationScope').value||'project';
    const reviews={...m.data.$reviews,[scope]:{revision:info.savedRevision,stage:$('reviewStage').value,notes:$('reviewComment').value}};
    await api('metadata','',{revision:m.revision,data:{...m.data,$reviews:reviews}});await readiness();
  });
  async function readiness() {
    const info=project(); if (!info?.savedRevision) { present($('readiness'),()=>t('review.noRevision'));return; }
    const m=await api('metadata'),scope=$('validationScope').value||'project', r=m.data.$reviews?.[scope], pol=m.data.$policy??{};
    $('requireEditorial').checked=!!pol.editorial;$('requireArt').checked=!!pol.art;$('requireTests').checked=!!pol.tests;
    const assets=info.assets.filter(a=>scope==='project'||a.uses.some(u=>u.scene===scope||u.chapters.includes(scope)));
    const outstanding=assets.filter(a=>a.requirement==='required' && (a.availability!=='available'||m.data[a.id]?.status!=='approved'||m.data[a.id]?.assignmentRevision!==a.assignmentRevision));
    const evidence=m.data.$tests?.revision===info.savedRevision?m.data.$tests.status:'pending';
    const stage=[...$('reviewStage').options].find(o=>o.value===r?.stage)?.dataset.t;
    present($('readiness'),()=>[t('review.readiness',{
      scope:scope==='project'?t('common.wholeProject'):scope,
      stage:r?.revision===info.savedRevision&&stage?t(stage):t('review.pending'),
      tests:labelOf(evidence), count:outstanding.length
    }),r?.notes].filter(Boolean).join(' '));
  }
  $('checkReadiness').onclick=()=>run(readiness);
  let scenarioBase;
  $('readScenarios').onclick=()=>run(async()=>{
    const m=await api('metadata');scenarioBase=JSON.stringify(m.data.$scenarios??[]);
    $('scenarioDefs').value=JSON.stringify(m.data.$scenarios??[],null,2);
  });
  $('saveScenarios').onclick=()=>run(async()=>{
    const m=await api('metadata'),list=JSON.parse($('scenarioDefs').value);
    if(!Array.isArray(list)||list.some(s=>!s.name||!s.chapter||!s.profile||!s.steps?.length))throw problem('review.invalidScenario');
    if(JSON.stringify(m.data.$scenarios??[])!==scenarioBase)throw problem('review.scenarioStale');
    await api('metadata','',{revision:m.revision,data:{...m.data,$scenarios:list,$tests:null}});
    scenarioBase=JSON.stringify(list);
  });
  $('playScenarios').onclick=()=>{const r=project()?.savedRevision;if(r)window.open(`./scenario.html?revision=${r}`,'_blank','noopener');};
  $('savePolicy').onclick=()=>run(async()=>{
    const m=await api('metadata');await api('metadata','',{revision:m.revision,data:{...m.data,$policy:{editorial:$('requireEditorial').checked,art:$('requireArt').checked,tests:$('requireTests').checked}}});await readiness();
  });
  $('gitStatus').onclick=()=>run(async()=>{
    const result=await api('git-status');
    present($('gitInfo'),()=>result.repository===false?t('server.noGit'):result.status);
  });
  return reset;
}
