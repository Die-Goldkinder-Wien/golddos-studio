import { assignFiles, exportSaved, prepare, accept, inspect, publishedRoot } from './workflow.js';
import { inspectMedia } from './media.js';
const $ = id => document.getElementById(id);
const statuses = ['unreviewed','in production','ready for review','approved'];
function options(id, values) {
  const node = $(id), previous = node.value;
  node.replaceChildren(...values.map(([value,label]) => new Option(label,value)));
  if (values.some(([v]) => v === previous)) node.value = previous;
}
export class Production {
  constructor({ api, run, changed, draft }) {
    this.api = api;
    this.draft = draft;
    options('reviewStatus',statuses.map(s=>[s,s]));
    options('productionFilter',[['','Any review status'],...statuses.map(s=>[s,s])]);
    this.page=0;
    for (const id of ['scope','assetSearch','assetType','requirement','availability','productionFilter','assetSort','sharedOnly']) $(id).oninput = () => {this.page=0;this.list();};
    $('previousAssets').onclick=()=>{this.page--;this.list();};
    $('nextAssets').onclick=()=>{this.page++;this.list();};
    $('downloadAssets').onclick=()=>download('asset-requirements.json',this.matches.map(a=>({...a,...this.metadata.data[a.id],reviewStatus:this.status(a)})));
    $('downloadList').onclick=()=>download('asset-requirements.txt',this.matches.map(a=>`${a.id} · ${a.type} · ${a.availability} · ${a.description}\n${a.uses.map(u=>`  ${u.scene} ${u.source} (${u.role})`).join('\n')}`).join('\n\n'));
    $('assetList').onchange = () => this.detail();
    $('setRuntimeStatus').onclick=()=>run(async()=>{
      if(this.draft()?.dirty && this.draft().base.path===this.info.registryFile)throw Error('Resolve the registry draft before changing its delivery status.');
      const row=this.current(),reg=structuredClone(this.info.registry),a=reg[row.id];
      a.production={...a.production,status:$('runtimeStatus').value};
      const file=this.info.registryFile;
      const c=await prepare([{path:file,base:this.info.candidate.files[file],text:JSON.stringify(reg,null,2)+'\n'}],this.info.inventoryRevision);
      await accept(c);await changed(await inspect());$('message').textContent='Engine delivery status saved.';
    });
    $('bulkNotes').onclick=()=>run(async()=>{
      const selected=[...$('bulkAssets').selectedOptions].map(o=>this.info.assets.find(a=>a.id===o.value));
      if(!selected.length)throw Error('Select at least one asset for a bulk status change.');
      const data={...this.metadata.data};
      for(const row of selected) data[row.id]={...data[row.id],status:$('reviewStatus').value,assignmentRevision:row.assignmentRevision};
      this.metadata=await api('metadata','',{data,revision:this.metadata.revision});
      this.list();$('message').textContent=`Updated ${selected.length} review statuses.`;
    });
    $('variant').onchange = () => this.image();
    $('saveNotes').onclick = () => run(async () => {
      const id = $('assetList').value, value = { name:$('assetName').value, notes:$('assetNotes').value, status:$('reviewStatus').value };
      value.assignmentRevision=this.current().assignmentRevision;
      this.metadata = await api('metadata','',{data:{...this.metadata.data,[id]:value},revision:this.metadata.revision});
      this.list(); $('message').textContent = 'Production notes saved.';
    });
    $('replaceAsset').onclick = () => run(async () => {
      const file = $('importFile').files[0], row = this.current();
      if (!file || !row) throw Error('Select an asset and a local image first.');
      if (this.draft()?.dirty && this.draft().base.path === this.info.registryFile) throw Error('Resolve the registry draft before importing.');
      const index = Number($('variant').value);
      await changed(await assignFiles(this.info,[{file,id:row.id,index,language:$('variantLanguage').value,category:$('repairCategory').value}]));
      $('message').textContent = `Assigned ${file.name} to ${row.id}.`;
    });
    $('exportPackage').onclick = () => run(async () => {
      const result = await exportSaved(this.info,$('exportName').value);
      $('exportResult').textContent = `${result.files} verified files → ${result.destination} · ${result.revision}`;
      $('openRelease').href=result.preview;$('openRelease').hidden=false;
      download('export-report.json',result);
    });
    const batch=[];
    $('queueAsset').onclick=()=>{const file=$('importFile').files[0], row=this.current(); if(!file || !row)return;
      batch.push({file,id:row.id,index:Number($('variant').value),language:$('variantLanguage').value,category:$('repairCategory').value,revision:this.info.inventoryRevision});
      $('batchList').textContent=batch.map(a=>`${a.file.name} → ${a.id} [${a.index}]`).join('\n');};
    $('clearBatch').onclick=()=>{batch.length=0;$('batchList').textContent='';};
    $('applyBatch').onclick=()=>run(async()=>{
      if (!batch.length || batch.some(a=>a.revision!==this.info.inventoryRevision)) throw Error('Review assignments for the current saved revision.');
      await changed(await assignFiles(this.info,batch));$('clearBatch').click();$('message').textContent='All queued assignments saved.';
    });
  }
  async load(info) {
    this.info = info;
    $('production').hidden = !info.inventoryRevision;
    if (!info.inventoryRevision) return;
    let notesProblem = '';
    try { this.metadata = await this.api('metadata'); }
    catch (e) { notesProblem = e.message; this.metadata = { data:{},revision:null }; }
    $('notesProblem').textContent = notesProblem;
    const contexts=new Set(info.definitions.filter(d=>/^(chapter|scene|location|entity|view|animation):/.test(d.ref)).map(d=>d.ref));
    for(const a of info.assets)for(const u of a.uses)if(u.source)contexts.add(u.source);
    options('scope',[['','Whole project'],...[...contexts].map(id=>[id,id])]);
    options('assetType',[['','Any type'],...Array.from(new Set(info.assets.map(r => r.type)),v=>[v,v])]);
    $('exportParent').textContent = info.exportDirectory ?? 'Configure an export directory to enable production export.';
    $('exportPackage').disabled = !info.exportDirectory || !info.savedRevision;
    $('saveNotes').disabled = !info.savedRevision || !!notesProblem;
    this.list();
  }
  follow(path) {
    if (!this.info?.assets || !this.metadata) return;
    const ref = this.info?.definitions?.find(d => d.file === path)?.ref;
    if (ref && [...$('scope').options].some(o=>o.value===ref)) { $('scope').value = ref;this.page=0;this.list(); }
  }
  current() { return this.info.assets.find(a => a.id === $('assetList').value); }
  status(row) {
    const meta = this.metadata.data[row.id];
    return meta?.assignmentRevision === row.assignmentRevision ? meta.status : 'unreviewed';
  }
  list() {
    const scope = $('scope').value, q = $('assetSearch').value.toLowerCase();
    const rows = this.info.assets.filter(a => {
      const meta = this.metadata.data[a.id] ?? {};
      return (!scope || a.uses.some(u => u.scenes.includes(scope) || u.chapters.includes(scope)||u.source===scope||u.source?.startsWith(scope+'/')||u.entity===scope||u.animation===scope)) &&
        `${a.id} ${meta.name ?? ''} ${a.description??''} ${meta.notes??''} ${a.variants.map(v=>v.path).join(' ')}`.toLowerCase().includes(q) &&
        (!$('assetType').value || a.type === $('assetType').value) &&
        (!$('requirement').value || a.requirement === $('requirement').value) &&
        (!$('productionFilter').value || $('productionFilter').value === this.status(a)) &&
        (!$('availability').value || a.availability === $('availability').value ||
          ($('availability').value === 'missing' && (!a.variants.length || a.variants.some(v => !v.available))));
    });
    this.matches=rows.filter(a=>!$('sharedOnly').checked || new Set(a.uses.map(u=>u.scene)).size>1)
      .sort((a,b)=>String(a[$('assetSort').value]).localeCompare(String(b[$('assetSort').value])) || a.id.localeCompare(b.id));
    this.page=Math.min(Math.max(0,this.page),Math.max(0,Math.ceil(this.matches.length/50)-1));
    $('previousAssets').disabled=this.page===0;$('nextAssets').disabled=(this.page+1)*50>=this.matches.length;
    options('assetList',this.matches.slice(this.page*50,this.page*50+50).map(a => [a.id,`${a.id} · ${a.availability} · ${a.requirement}`]));
    $('bulkAssets').replaceChildren(...this.matches.slice(this.page*50,this.page*50+50).map(a=>new Option(a.id,a.id)));
    const counts=new Map();
    for(const a of this.matches)for(const k of [a.availability,this.status(a)])counts.set(k,(counts.get(k)??0)+1);
    $('assetCount').textContent = `${this.info.savedRevision?'':'Partial inventory — direct references only · '}${this.matches.length} distinct assets · ${[...counts].map(([k,v])=>`${v} ${k}`).join(', ')} · page ${this.page+1}`;
    this.detail();
  }
  detail() {
    const row = this.current(); $('assetDetail').hidden = !row;
    if (!row) return;
    $('repairCategoryLabel').hidden=row.type!=='unregistered';
    const statuses=this.info.runtimeStatuses??[];
    $('runtimeControl').hidden=!statuses.length||!this.info.registry[row.id];
    options('runtimeStatus',statuses.map(s=>[s,s]));
    $('runtimeStatus').value=this.info.registry[row.id]?.production?.status??'';
    const meta = this.metadata.data[row.id] ?? {};
    $('assetName').value = meta.name ?? ''; $('assetNotes').value = meta.notes ?? ''; $('reviewStatus').value = this.status(row);
    $('uses').textContent = [row.description,...row.uses.map(u => `${u.file} · ${u.role} · ${u.scene??u.scenes.join(', ')} · ${u.chapters.join(', ')} ${u.width?`${u.width}×${u.height}`:''} ${u.state??''} ${u.ms?u.ms+'ms':''}`)].filter(Boolean).join('\n') || 'No registered uses.';
    options('variant',[...row.variants.map((v,i) => [String(i),`${v.path} (${v.language ?? 'neutral'}, ${v.available ? 'file' : 'missing'})`]),
      [String(row.variants.length),'Add variant']]);
    $('importFile').value = ''; this.image();
  }
  image() {
    const row = this.current(), v = row?.variants[Number($('variant').value)];
    $('variantLanguage').disabled = !!v; $('variantLanguage').value = v?.language ?? '';
    const img = $('assetImage');
    inspectMedia(this.info,row,v).catch(e=>{$('imageInfo').textContent=e.message;});
    const url=v?.available&&this.info.savedRevision?new URL(v.path,publishedRoot(this.info.savedRevision)).href:'';
    const audio=$('assetAudio');audio.pause();audio.removeAttribute('src');audio.hidden=true;
    const sample=$('fontSample');sample.hidden=true;
    if(url && row.type==='audio'){audio.src=url;audio.hidden=false;}
    if(url && row.type==='font'){
      const name='studio-'+v.hash.slice(0,12), face=new FontFace(name,`url(${url})`);
      face.load().then(f=>{if(this.current()?.id===row.id){document.fonts.add(f);sample.style.fontFamily=name;sample.hidden=false;}}).catch(()=>{$('imageInfo').textContent='Font decode failed.';});
    }
    if (url && row.type==='image') { img.src = url; img.hidden = false; }
    else { img.removeAttribute('src'); img.hidden = true; $('imageInfo').textContent = 'No file assigned for inspection.'; }
    if(url && row.type!=='image') $('imageInfo').textContent=`${row.type}: ${v.path}`;
    img.onload = () => {
      const c=document.createElement('canvas');c.width=Math.min(128,img.naturalWidth);c.height=Math.min(128,img.naturalHeight);
      const ctx=c.getContext('2d');ctx.drawImage(img,0,0,c.width,c.height);
      const alpha=ctx.getImageData(0,0,c.width,c.height).data.some((v,i)=>i%4===3&&v<255);
      $('imageInfo').textContent = `${img.naturalWidth} × ${img.naturalHeight} · ${alpha?'transparency detected':'no transparency detected in thumbnail'}`;
    };
    img.onerror = () => { $('imageInfo').textContent = 'This browser could not decode the assigned image.'; };
  }
}
export function download(name,data) {
  const blob=new Blob([typeof data==='string'?data:JSON.stringify(data,null,2)],{type:name.endsWith('.json')?'application/json':'text/plain'});
  const url=URL.createObjectURL(blob), a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);
}
