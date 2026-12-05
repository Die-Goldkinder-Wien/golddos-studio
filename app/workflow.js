import {t, problem, uiLanguage} from './i18n.js';
// PHP stages exact bytes; the actual Engine preflights them in the author's browser.
import {readNames,studioName} from './story/names.js';
export async function api(route, path = '', changes) {
  const headers={'X-Studio-Language':uiLanguage};
  const res = await fetch(`./api/${route}?${new URLSearchParams({path})}`, changes === undefined ? {headers} :
    {method:'POST', headers:{...headers,'Content-Type':'application/json'}, body:JSON.stringify(changes)});
  const data = await res.json();
  if (!res.ok) throw Object.assign(new Error(data.error.message),data.error);
  return data;
}
const jsonAt = async (url,file) => {
  const res = await fetch(url);
  if (!res.ok) {
    const err=problem('validation.missingFile',{file});
    throw Object.assign(err,{diagnostic:{code:'LOAD.UNAVAILABLE',file,pointer:'',severity:'error',message:err.message,...err}});
  }
  const {parseDocument} = await import('./web/engine/json.js');
  return parseDocument(await res.text(),{file,pointer:''});
};
export const publishedRoot = revision => new URL(`./dev/published/${revision}/`,import.meta.url);
const rootOf = c => c.published?publishedRoot(c.revision):new URL(`./candidate/${c.ticket}/`,import.meta.url);
// Preserve the Engine's diagnostic verbatim or describe a Studio failure with its own locale key.
function diagnostic(error,fields) {
  return error.diagnostic ?? {...fields,code:error.code??fields.code,severity:'error',file:error.path||fields.file,
    message:error.message,...(error.messageKey?{messageKey:error.messageKey,values:error.values}:{})};
}
const chapters=new Map();
const fingerprint=(c,file)=>file==='manifest.json'?c.originalManifest:c.files[file]??null;
// Cache the actual reads of a fresh Engine package per chapter/language. This
// includes failed optional/placeholder requests; a newly present file invalidates it.
async function chapterEvidence(c,chapter,language) {
  const key=JSON.stringify([c.manifest.packageId,chapter,language]), prev=chapters.get(key);
  if(prev&&[...prev.reads].every(([f,h])=>fingerprint(c,f)===h))return prev.result;
  const root=rootOf(c),reads=new Map(),{openPackage}=await import('./web/engine/content.js');
  const pkg=await openPackage(root,{mode:'development',language,fetcher:(url,opt)=>{
    const f=decodeURIComponent(url.pathname.slice(root.pathname.length));reads.set(f,fingerprint(c,f));return fetch(url,opt);
  }});
  const doc=await pkg.definition(chapter),contexts=[],scenes=[],entities={};
  const title=key=>typeof pkg.lookupText(key)==='string'?pkg.lookupText(key):'';
  for(const profile of doc.profiles){const entry=await pkg.entry(chapter,profile);contexts.push({chapter,profile,scene:entry.profile.scene});}
  for(const scene of doc.scenes){
    const d=await pkg.definition(scene),{location,library,media}=await pkg.prepareScene(doc,scene,{preflight:true});
    const characters=new Set();
    for(const obj of d.objects)if(obj.entity){
      entities[`${scene}/${obj.id}`]=obj.entity;
      if((await pkg.definition(obj.entity)).category==='character')characters.add(obj.entity);
    }
    // Keep only small, serialisable references for the editorial artboard. Gameplay stays in the Engine.
    const keys=new Set();
    function collect(value) {
      if(typeof value==='string' && pkg.lookupText(value)!==undefined)keys.add(value);
      else if(value && typeof value==='object')Object.values(value).forEach(collect);
    }
    [d,location,...library.values()].forEach(collect);
    const paths=Object.fromEntries([...media].filter(([,v])=>v.path).map(([k,v])=>[k,v.path]));
    scenes.push({scene,title:title(d.title),titleKey:d.title,location:d.location,entities:[...new Set(d.objects.map(o=>o.entity).filter(Boolean))],
      board:boardData(d,location,library,characters,paths),textKeys:[...keys]});
  }
  const assets=(await pkg.assetRequirements(chapter)).assets;
  const result={chapter,title:title(doc.title),entryScene:doc.entryScene,scenes,contexts,entities,assets,diagnostics:pkg.diagnostics()};
  chapters.set(key,{reads,result});return result;
}
function boardData(scene,location,library,characters,paths){
  const layers=(location.layers??[]).map(l=>({...l,frame:library.get(l.animation)?.frames?.[0]}));
  const objects=scene.objects.map(({id,x,y,width,height,asset,anchor,layer,scale,rotation,depth,label,sprite,entity,action})=>({
    id,x,y,width,height,asset,anchor,layer,scale,rotation,depth,entity,character:characters.has(entity),labelKey:label,states:sprite?.states,
    encounter:action?.params?.dialogue??action?.params?.event??action?.params?.view??action?.params?.puzzle
  }));
  return {width:location.width,height:location.height,background:location.background,layers,objects,paths};
}

// A design surface needs resolved definitions and artwork, not a playable
// chapter context. Never invent chapter membership or register a test profile.
export async function standaloneScene(info,scene){
  const {openPackage}=await import('./web/engine/content.js');
  const pkg=await openPackage(publishedRoot(info.savedRevision),{mode:'development'});
  const d=await pkg.definition(scene),location=await pkg.definition(d.location),library=new Map(),characters=new Set();
  for(const layer of location.layers??[])if(layer.animation)library.set(layer.animation,await pkg.definition(layer.animation));
  for(const ref of new Set(d.objects.map(o=>o.entity).filter(Boolean)))
    if((await pkg.definition(ref)).category==='character')characters.add(ref);
  const board=boardData(d,location,library,characters,{});
  const images=[board.background,...board.layers.map(l=>l.frame?.asset??l.asset),...board.objects.map(o=>o.asset)];
  for(const id of new Set(images.filter(Boolean))){const {path}=await pkg.resolveAsset(id);if(path)board.paths[id]=path;}
  return {scene,title:pkg.lookupText(d.title),location:d.location,board};
}
function blocker(report) {
  return Object.assign(Error(report.diagnostics[0]?.message ?? t('validation.preflightFailed')),{code:'VALIDATION_FAILED',report});
}
export async function validate(c, profile='development', scope='') {
  if (!c.project) return {scope:'workspace',profile,status:'pending',diagnostics:[]};
  const report={scope:scope || 'package',profile,status:'passed',diagnostics:[],revision:c.revision,languages:[]};
  try {
    if (!c.engine) throw problem('validation.configureEngine');
    const root=rootOf(c), {loadContracts}=await import('./web/contracts/validate.js');
    const {openPackage,validatePackage}=await import('./web/engine/content.js');
    const m=await jsonAt(new URL('manifest.json?source',root),'manifest.json');
    const sourcePath=p=>new URL(p.split('/').map(encodeURIComponent).join('/'),root);
    const where={file:'manifest.json',pointer:'/schemaSet'};
    const contracts=await loadContracts(m.schemaSet,where);
    contracts.check('manifest',m,{file:'manifest.json'}); contracts.compatible(m,where);
    for (const language of Object.keys(m.locales.files)) {
      const production=profile==='production';
      // Checkpoint compatibility belongs to the source manifest. Preview needs
      // the content-addressed ID; released games keep the author's revision.
      const options={contracts,mode:profile,expectedRevision:production?m.revision:c.revision,language,
        ...(production?{fetcher:(url,opts)=>fetch(url.href===new URL('manifest.json',root).href?new URL('manifest.json?source',root):url,opts)}:{})};
      if (!scope) {
        const r=await validatePackage(root,options);
        report.diagnostics.push(...r.diagnostics.map(d=>({...d,language})));
        report.languages.push({language,status:r.status});
        if (r.status!=='passed') report.status='failed';
      } else {
        const pkg=await openPackage(root,options);
        let matched=false;
        for (const chapter of pkg.game.chapters) {
          const doc=await pkg.definition(chapter);
          if (chapter!==scope && !doc.scenes.includes(scope)) continue;
          matched=true; await pkg.entry(chapter);
          for (const scene of chapter===scope?doc.scenes:[scope]) await pkg.prepareScene(doc,scene,{preflight:true});
        }
        if (!matched) throw problem('validation.unknownScope',{scope});
        report.diagnostics.push(...pkg.diagnostics().map(d=>({...d,language})));
        report.languages.push({language,status:'passed'});
      }
    }
    if (profile==='production' && report.status==='passed') {
      for (const file of m.notices??[]) if (!Object.hasOwn(c.files,file)) throw problem('validation.missingNotice',{file});
      const reg=await jsonAt(new URL(m.assetRegistry,root),m.assetRegistry);
      for (const [id,a] of Object.entries(reg)) for (const v of a.variants) {
        if (!Object.hasOwn(c.files,v.path) && a.production?.optional) continue;
        const r=await fetch(sourcePath(v.path));
        if (!r.ok) throw Object.assign(Error(),{diagnostic:diagnostic(problem('validation.missingVariant'),{code:'ASSET.REQUIRED',file:v.path,ref:id})});
        await mediaCheck(await r.blob(),v.path,a.category,{file:v.path,ref:id},m.budgets?.assetBytes);
      }
    }
  } catch (e) {
    report.status='failed';
    report.diagnostics.push(diagnostic(e,{code:'VALIDATION',category:'studio',file:'manifest.json',pointer:''}));
  }
  return report;
}
export async function mediaCheck(blob,path,category,where,limit) {
  const {checkAsset}=await import('./web/engine/asset-check.js');
  await checkAsset(blob,path,category,where,limit);
  if (category==='model') (await import('./web/engine/glb.js')).checkGlb(await blob.arrayBuffer(),where);
  if (category==='image') {
    if(path.toLowerCase().endsWith('.svg')){
      const doc=new DOMParser().parseFromString(await blob.text(),'image/svg+xml');
      const external=[...doc.querySelectorAll('*')].some(el=>[...el.attributes].some(a=>
        /^on/i.test(a.name)||(a.localName==='href'&&!a.value.startsWith('#'))));
      if(external||doc.doctype||doc.querySelector('parsererror,script,foreignObject'))throw problem('validation.selfContained',{path});
    }
    const img=new Image(), url=URL.createObjectURL(blob);
    try { img.src=url; await img.decode(); return {width:img.naturalWidth,height:img.naturalHeight}; }
    catch { throw Object.assign(problem('validation.unreadableImage'),{diagnostic:diagnostic(problem('validation.decodeImage'),{...where,code:'ASSET.INVALID'})}); }
    finally { URL.revokeObjectURL(url); }
  }
}
export const prepare=(edits=[],expected)=>api('prepare','',{edits,expected});
// If Engine preflight fails, expose only provable direct references for repair.
// The full manifest still comes exclusively from pkg.assetRequirements().
async function repairInventory(info,c) {
  const m=c.manifest,root=rootOf(c),{loadContracts}=await import('./web/contracts/validate.js');
  const contracts=await loadContracts(m.schemaSet);contracts.check('manifest',m);contracts.compatible(m);
  const schema=await(await fetch(`./web/contracts/${m.schemaSet}/schema.json`)).json(), registry=await jsonAt(new URL(m.assetRegistry,root),m.assetRegistry);
  contracts.check('assets',registry);
  const rows=new Map(),docs=[];
  for(const [id,a] of Object.entries(registry)){
    const variants=a.variants.map(v=>({...v,available:!!c.files[v.path],hash:c.files[v.path]}));
    rows.set(id,{id,type:a.category,requirement:'unreferenced',variants,uses:[],assignmentRevision:c.assignments[id],availability:variants.some(v=>v.available)?'available':'missing'});
  }
  for(const [ref,file] of Object.entries(m.definitions)){
    try {const d=await jsonAt(new URL(file,root),file);contracts.check(d.kind,d);docs.push([ref,file,d]);}catch{/* invalid definitions remain editable as raw JSON */}
  }
  function walk(spec,v,p,cb){
    if(!spec||v==null)return;
    if(spec.$ref?.endsWith('/ref')&&typeof v==='string'&&v.startsWith('asset:'))cb(v,p);
    if(spec.$ref)spec=schema.$defs[spec.$ref.split('/').at(-1)];
    if(Array.isArray(v))v.forEach((x,i)=>walk(spec?.items,x,p+'/'+i,cb));
    else if(typeof v==='object')for(const [k,x] of Object.entries(v))walk(spec?.properties?.[k]??spec?.additionalProperties,x,p+'/'+k,cb);
  }
  for(const [ref,file,d] of docs){
    const scenes=d.kind==='scene'?[ref]:docs.filter(([, ,s])=>s.kind==='scene'&&s.location===ref).map(([id])=>id);
    const chapters=docs.filter(([, ,ch])=>ch.kind==='chapter'&&ch.scenes.some(s=>scenes.includes(s))).map(([id])=>id);
    walk(schema.$defs[d.kind],d,'',(id,pointer)=>{
      if(!rows.has(id))rows.set(id,{id,type:'unregistered',variants:[],uses:[],availability:'missing',assignmentRevision:null});
      const a=rows.get(id);a.requirement='required';a.uses.push({file,pointer,role:pointer,scenes,chapters});
    });
  }
    for(const d of info.report.diagnostics)if(rows.has(d.ref)&&['asset','model'].includes(d.category))rows.get(d.ref).availability='invalid';
    Object.assign(info,{assets:[...rows.values()],registry,inventoryRevision:c.revision,capabilities:contracts.catalogue.capabilities});
}
export async function accept(c) {
  if (c.project) {
    const report=await validate(c);
    if (report.status!=='passed') throw blocker(report);
  }
  return api('commit','',{ticket:c.ticket,revision:c.revision});
}
export async function inspect(verified) {
  const base=await api('project');
  if (!base.project) return {...base,mode:'directory'};
  const info={...base,mode:'project',definitions:[],contexts:[],assets:[],spatialFields:['x','y']};
  if (!base.engine) return {...info,mode:'missing-engine',readOnly:true};
  try {
    info.schemaSets=(await import('./web/contracts/validate.js')).schemaSets;
    const c=await prepare(), m=c.manifest, root=rootOf(c);
    Object.assign(info,{candidate:c,packageId:m.packageId,requiredSchema:m.schemaSet,schemaSet:m.schemaSet,requires:m.requires,
      registryFile:m.assetRegistry,definitions:Object.entries(m.definitions).map(([ref,file])=>({ref,file})),
      related:[...new Set(['manifest.json',m.assetRegistry,...Object.values(m.locales.files),...(m.notices??[])])]});
    const report=info.report=verified?.status==='passed' && verified.revision===c.revision && verified.profile==='development'
      ? verified : await validate(c);
    if (report.status!=='passed') {
      info.readOnly=report.diagnostics.some(d=>d.code.startsWith('COMPAT.'));
      if(!info.readOnly)try{await repairInventory(info,c);}catch{/* primary Engine diagnostic remains authoritative */}
      return info;
    }
    const {openPackage}=await import('./web/engine/content.js');
    const pkg=await openPackage(root,{mode:'development'});
    info.sourceTexts=await jsonAt(new URL(m.locales.files[m.locales.default],root),m.locales.files[m.locales.default]);
    try {info.storyNames=await readNames(api);} catch (error) {info.storyNamesError=error.message;}
    const game=await pkg.definition(m.entryGame);
    info.gameTitle=game.title?info.sourceTexts[game.title]:null;
    if (game.hud?.stylesheet) info.related.push(game.hud.stylesheet);
    Object.assign(info,{engineApi:pkg.contracts.catalogue.engineApi,capabilities:pkg.contracts.catalogue.capabilities});
    const registry=await jsonAt(new URL(m.assetRegistry,root),m.assetRegistry), rows=new Map();
    for (const [id,a] of Object.entries(registry)) {
      const variants=a.variants.map(v=>({...v,available:Object.hasOwn(c.files,v.path),hash:c.files[v.path]??null}));
      rows.set(id,{id,type:a.category,requirement:'unreferenced',variants,uses:[],description:a.production?.description??'',
        assignmentRevision:c.assignments[id],availability:variants.some(v=>v.available)?'available':'missing'});
    }
    info.navigation=[];info.entryChapter=game.entryChapter;
    for (const chapter of game.chapters) {
      const e=await chapterEvidence(c,chapter,m.locales.default);
      info.navigation.push({chapter,title:e.title||studioName(info.storyNames?.data,chapter,m.locales.default),entryScene:e.entryScene,scenes:e.scenes});info.contexts.push(...e.contexts);
      for (const a of e.assets) {
        const row=rows.get(a.id);
        row.requirement=a.mandatory?'required':'optional'; row.availability=({file:'available',placeholder:'placeholder',unavailable:'missing'})[a.resolution];
        row.description=a.description??row.description; row.engineStatus=a.status;
        for (const u of a.uses) row.uses.push({...u,entity:e.entities[u.source],scenes:[u.scene],chapters:[chapter],file:m.definitions[u.source]??u.source,pointer:u.role});
      }
    }
    info.assets=[...rows.values()]; info.registry=registry;
    await api('commit','',{ticket:c.ticket,revision:c.revision});
    c.published=true;info.savedRevision=info.inventoryRevision=c.revision;
  } catch (e) {
    info.report={profile:'development',status:'failed',diagnostics:[diagnostic(e,{code:'INSPECT',file:'manifest.json'})]};
  }
  return info;
}
export async function checkDraft(draft,project,profile='development',scope='') {
  if (draft && project.mode==='project' && (draft.base.path.endsWith('.json') || project.definitions.some(d=>d.file===draft.base.path))) {
    try { (await import('./web/engine/json.js')).parseDocument(draft.text,{file:draft.base.path,pointer:''}); }
    catch(e) { throw blocker({profile,status:'failed',diagnostics:[e.diagnostic]}); }
  }
  const c=await prepare(draft?[{path:draft.base.path,base:draft.base.revision,text:draft.text}]:[]);
  if(draft && c.project && c.revision===project.savedRevision && !Object.hasOwn(c.files,draft.base.path)){
    return {candidate:c,report:{scope:'document',profile,status:'pending',diagnostics:[{code:'NOT_REGISTERED',category:'workspace',severity:'information',file:draft.base.path,messageKey:'validation.notRegistered',message:t('validation.notRegistered')}]}};
  }
  return {candidate:c,report:await validate(c,profile,scope)};
}
// Lightweight continuous checks overlay a draft on the current immutable
// package. No source/candidate write, no preflight of every other chapter.
export async function liveDraft(draft,project) {
  const file=draft.base.path;
  const report={profile:'development',scope:'definition',status:'passed',diagnostics:[]};
  const ref=project.definitions.find(d=>d.file===file)?.ref;
  if(!project.savedRevision||!ref)return {...report,status:'pending',diagnostics:[{code:'FULL_CHECK_PENDING',severity:'information',file,messageKey:'validation.fullCheck',message:t('validation.fullCheck')}]};
  try{
    const root=rootOf(project.candidate), {openPackage}=await import('./web/engine/content.js');
    const pkg=await openPackage(root,{mode:'development',fetcher:(url,opts)=>url.href===new URL(file,root).href?new Response(draft.text):fetch(url,opts)});
    await pkg.definition(ref);
    if(ref.startsWith('scene:'))for(const chapterRef of pkg.game.chapters){
      const chapter=await pkg.definition(chapterRef);
      if(chapter.scenes.includes(ref))await pkg.prepareScene(chapter,ref,{preflight:true});
    }
    report.diagnostics.push(...pkg.diagnostics());
  }catch(e){report.status='failed';report.diagnostics.push(diagnostic(e,{code:'VALIDATION',file}));}
  return report;
}
export async function saveDraft(draft,project) {
  const file=draft.base.path,ref=project.definitions?.find(d=>d.file===file)?.ref;
  const candidate=await prepare([{path:file,base:draft.base.revision,text:draft.text}]);
  const runtimeUnchanged=candidate.revision===project.savedRevision && !Object.hasOwn(candidate.files,draft.base.path);
  let report;
  if(runtimeUnchanged)report=project.report;
  else if(ref?.startsWith('scene:') && project.savedRevision && candidate.originalManifest===project.candidate.originalManifest &&
    [...new Set([...Object.keys(candidate.files),...Object.keys(project.candidate.files)])].every(f=>f===file||f==='manifest.json'||candidate.files[f]===project.candidate.files[f])){
    // Only one scene in a previously verified package changed. All other
    // definition identities/bytes are identical. Reuse unaffected chapter evidence.
    report={profile:'development',scope:ref,status:'passed',revision:candidate.revision,diagnostics:[]};
    try {
      const {openPackage}=await import('./web/engine/content.js');
      for(const language of Object.keys(candidate.manifest.locales.files)){
        const pkg=await openPackage(rootOf(candidate),{mode:'development',language});await pkg.definition(ref);
        for(const chapter of pkg.game.chapters){const e=await chapterEvidence(candidate,chapter,language);
          report.diagnostics.push(...e.diagnostics.map(d=>({...d,revision:candidate.revision,language})));}
      }
    }catch(e){report.status='failed';report.diagnostics.push(diagnostic(e,{code:'VALIDATION',file}));}
  } else report=await validate(candidate);
  if (candidate.project && report.status!=='passed' && !runtimeUnchanged) throw blocker(report);
  await api('commit','',{ticket:candidate.ticket,revision:candidate.revision});
  return {...await api('document',draft.base.path),packageRevision:candidate.revision,report};
}
export async function assignFiles(info, assignments) {
  const reg=structuredClone(info.registry), edits=[], paths=new Set(), targets=new Set();
  for (const {file,id,index,language,category} of assignments) {
    if(!reg[id]&&info.assets.some(a=>a.id===id&&a.type==='unregistered'))reg[id]={category,variants:[]};
    const a=reg[id]; if (!a || targets.has(`${id}/${index}`) || !Number.isInteger(index)||index<0||index>a.variants.length) throw problem('validation.singleAssignment');
    if(language && !Object.hasOwn(info.candidate.manifest.locales.files,language)) throw problem('validation.declaredLanguage');
    targets.add(`${id}/${index}`);
    const ext=file.name.split('.').pop().toLowerCase();
    await mediaCheck(file,file.name,a.category,{file:file.name,ref:id},info.candidate.manifest.budgets?.assetBytes);
    const res=await fetch('./api/upload',{method:'POST',headers:{'X-Studio-Language':uiLanguage},body:file}); const uploaded=await res.json();
    if (!res.ok) throw Object.assign(Error(uploaded.error.message),uploaded.error);
    const path=info.registryFile.split('/').slice(0,-1).concat(`art-${uploaded.hash}.${ext}`).join('/');
    if (!paths.has(path)) {
      const current=await api('fingerprint',path);
      if (current.revision && current.revision!==uploaded.hash) throw problem('validation.nameCollision',{path});
      edits.push({path,base:current.revision,blob:uploaded.hash}); paths.add(path);
    }
    a.variants.splice(index,1,{...(a.variants[index]??(language?{language}:{})),path});
  }
  edits.push({path:info.registryFile,base:info.candidate.files[info.registryFile],text:JSON.stringify(reg,null,2)+'\n'});
  const c=await prepare(edits,info.inventoryRevision);
  await accept(c); return inspect();
}
export async function exportSaved(info,name) {
  const report=await validate(info.candidate,'production');
  if (report.status!=='passed') throw blocker(report);
  const {data}=await api('metadata'),policy=data.$policy??{},review=data.$reviews?.project;
  if(policy.editorial && (review?.revision!==info.savedRevision || review?.stage!=='Editorially approved')) throw problem('export.editorialPending');
  if(policy.tests && (data.$tests?.revision!==info.savedRevision||data.$tests?.status!=='passed')) throw problem('export.testsPending');
  if(policy.art){
    const missing=info.assets.filter(a=>a.requirement==='required' && (data[a.id]?.status!=='approved'||data[a.id]?.assignmentRevision!==a.assignmentRevision));
    if(missing.length)throw problem('export.missingArt',{assets:missing.map(a=>a.id).join(', ')});
  }
  const result=await api('export','',{revision:info.savedRevision,name});
  const {validatePackage}=await import('./web/engine/content.js');
  const root=new URL(result.preview+'content/',import.meta.url),verified=[];
  for (const language of Object.keys(info.candidate.manifest.locales.files)) {
    const r=await validatePackage(root,{mode:'production',language,expectedRevision:result.contentRevision});
    if(r.status!=='passed')throw blocker({...r,diagnostics:[...r.diagnostics,{code:'EXPORT_NOT_VERIFIED',severity:'error',
      message:t('export.unverified',{path:result.destination})}]});
    verified.push(language);
  }
  return {...result,report,verifiedLanguages:verified};
}
