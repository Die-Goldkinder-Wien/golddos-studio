import { assignFiles, exportSaved, prepare, accept, inspect, publishedRoot } from './workflow.js';
import { inspectMedia } from './media.js';
import {labelOf,pretty,node} from './display.js';
const $ = id => document.getElementById(id);
const statuses = ['unreviewed','in production','ready for review','approved'];
function options(id, values) {
  const node = $(id), previous = node.value;
  node.replaceChildren(...values.map(([value,label]) => new Option(label,value)));
  if (values.some(([v]) => v === previous)) node.value = previous;
}
export class Production {
  constructor({ api, run, changed, draft, render }) {
    this.api = api;
    this.draft = draft;
    this.render=render;
    options('reviewStatus',statuses.map(s=>[s,labelOf(s)]));
    options('productionFilter',[['','Alle Freigaben'],...statuses.map(s=>[s,labelOf(s)])]);
    this.page=0;
    this.noteDirty=false;
    for(const id of ['assetName','assetNotes','reviewStatus'])$(id).oninput=()=>{
      this.noteDirty=this.noteValues()!==this.noteBase;render();
    };
    for (const id of ['scope','assetSearch','assetType','requirement','availability','productionFilter','assetSort','sharedOnly']) $(id).oninput = () => {this.page=0;this.list();};
    $('previousAssets').onclick=()=>{this.page--;this.list();};
    $('nextAssets').onclick=()=>{this.page++;this.list();};
    $('downloadAssets').onclick=()=>download('asset-requirements.json',this.matches.map(a=>({...a,...this.metadata.data[a.id],reviewStatus:this.status(a)})));
    $('downloadList').onclick=()=>download('asset-requirements.txt',this.matches.map(a=>`${a.id} · ${a.type} · ${a.availability} · ${a.description}\n${a.uses.map(u=>`  ${u.scene} ${u.source} (${u.role})`).join('\n')}`).join('\n\n'));
    $('assetList').onchange = () => {
      if(this.lastAsset===$('assetList').value){this.onPick?.();return;}
      if(!this.leaveFile()){$('assetList').value=this.lastAsset;return;}
      this.detail();this.onPick?.();render();
    };
    $('importFile').onchange=()=>{this.uploadRevision=this.info.inventoryRevision;this.pending();render();};
    $('discardFile').onclick=()=>{this.clearFile();render();};
    $('setRuntimeStatus').onclick=()=>run(async()=>{
      if(this.draft()?.dirty)throw Error('Speichere zuerst deinen Entwurf.');
      const row=this.current(),reg=structuredClone(this.info.registry),a=reg[row.id];
      a.production={...a.production,status:$('runtimeStatus').value};
      const file=this.info.registryFile;
      const c=await prepare([{path:file,base:this.info.candidate.files[file],text:JSON.stringify(reg,null,2)+'\n'}],this.info.inventoryRevision);
      await accept(c);await changed(await inspect());$('message').textContent='Lieferstatus gespeichert.';
    });
    $('bulkNotes').onclick=()=>run(async()=>{
      const selected=[...$('bulkAssets').selectedOptions].map(o=>this.info.assets.find(a=>a.id===o.value));
      if(!selected.length)throw Error('Wähle mindestens ein Medium für die Sammelfreigabe.');
      const data={...this.metadata.data};
      for(const row of selected) data[row.id]={...data[row.id],status:$('reviewStatus').value,assignmentRevision:row.assignmentRevision};
      this.metadata=await api('metadata','',{data,revision:this.metadata.revision});
      this.list();$('message').textContent=`Beurteilung für ${selected.length} Medien gespeichert.`;
    });
    $('variant').onchange = () => this.image();
    $('saveNotes').onclick = () => run(async () => {
      const id = $('assetList').value, value = { name:$('assetName').value, notes:$('assetNotes').value, status:$('reviewStatus').value };
      value.assignmentRevision=this.current().assignmentRevision;
      this.metadata = await api('metadata','',{data:{...this.metadata.data,[id]:value},revision:this.metadata.revision});
      this.noteDirty=false;this.list(); $('message').textContent = 'Notizen gespeichert.';
    });
    $('replaceAsset').onclick = () => run(async () => {
      const file = $('importFile').files[0], row = this.current();
      if (!file || !row) throw Error('Wähle ein Medium und die passende Datei.');
      if (this.draft()?.dirty) throw Error('Speichere zuerst deinen Entwurf.');
      if(this.uploadRevision!==this.info.inventoryRevision)throw Error('Das Projekt hat sich seit der Dateiauswahl geändert. Wähle die Datei nach dem Prüfen erneut.');
      const index = Number($('variant').value);
      const info=await assignFiles(this.info,[{file,id:row.id,index,language:$('variantLanguage').value,category:$('repairCategory').value}]);
      this.clearFile();await changed(info);this.focusAsset(row.id);
      $('message').textContent = `„${file.name}“ ist jetzt in der Arbeitskopie zugeordnet.`;
    });
    $('exportPackage').onclick = () => run(async () => {
      $('openRelease').hidden=$('downloadExport').hidden=true;
      const name=$('exportName').value.trim();
      if(!/^[a-z0-9][a-z0-9_-]{0,79}$/i.test(name))throw Error('Benutze für den Ordnernamen Buchstaben (A–Z), Zahlen, Bindestriche oder Unterstriche.');
      $('exportResult').textContent='Der gespeicherte Stand wird geprüft …';
      const result = await exportSaved(this.info,name);
      $('exportResult').textContent = `${result.files} Dateien geprüft und exportiert.`;
      $('openRelease').href=result.preview;$('openRelease').hidden=false;
      this.exportReport=result;$('downloadExport').hidden=false;
      $('exportName').value='';
    });
    $('downloadExport').onclick=()=>{if(this.exportReport)download('exportbericht.json',this.exportReport);};
    const batch=[];
    $('queueAsset').onclick=()=>{const file=$('importFile').files[0], row=this.current(); if(!file || !row)return;
      batch.push({file,id:row.id,index:Number($('variant').value),language:$('variantLanguage').value,category:$('repairCategory').value,revision:this.info.inventoryRevision});
      $('batchList').textContent=batch.map(a=>`${a.file.name} → ${pretty(a.id)}`).join('\n');this.clearFile();render();};
    $('clearBatch').onclick=()=>{batch.length=0;$('batchList').textContent='';};
    $('applyBatch').onclick=()=>run(async()=>{
      if (!batch.length || batch.some(a=>a.revision!==this.info.inventoryRevision)) throw Error('Prüfe die Liste für den aktuellen Projektstand.');
      if(this.draft()?.dirty)throw Error('Speichere zuerst deinen Entwurf.');
      await changed(await assignFiles(this.info,batch));$('clearBatch').click();$('message').textContent='Alle vorgemerkten Zuordnungen gespeichert.';
    });
  }
  async load(info) {
    this.info = info;this.noteDirty=false;
    $('exportParent').textContent = info.exportDirectory || 'Kein Exportordner eingerichtet.';
    $('production').hidden = !info.inventoryRevision;
    if (!info.inventoryRevision) return;
    let notesProblem = '';
    try { this.metadata = await this.api('metadata'); }
    catch (e) { notesProblem = e.message; this.metadata = { data:{},revision:null }; }
    $('notesProblem').textContent = notesProblem;
    const contexts=new Set(info.definitions.filter(d=>/^(chapter|scene|location|entity|view|animation):/.test(d.ref)).map(d=>d.ref));
    for(const a of info.assets)for(const u of a.uses)if(u.source)contexts.add(u.source);
    const titles=new Map((info.navigation??[]).flatMap(c=>[[c.chapter,c.title||pretty(c.chapter)],...c.scenes.map(s=>[s.scene,s.title||pretty(s.scene)])]));
    options('scope',[['','Gesamtes Projekt'],...[...contexts].map(id=>[id,titles.get(id)??pretty(id)])]);
    options('assetType',[['','Alle Typen'],...Array.from(new Set(info.assets.map(r => r.type)),v=>[v,labelOf(v)])]);
    $('exportPackage').disabled = !info.exportDirectory || !info.savedRevision;
    $('saveNotes').disabled = !info.savedRevision || !!notesProblem;
    this.list();
  }
  follow(path) {
    if (!this.info?.assets || !this.metadata) return;
    const ref = this.info?.definitions?.find(d => d.file === path)?.ref;
    if (ref && [...$('scope').options].some(o=>o.value===ref)) { $('scope').value = ref;this.page=0;this.list(); }
  }
  current() { return this.info?.assets?.find(a => a.id === $('assetList').value); }
  noteValues(){return JSON.stringify(['assetName','assetNotes','reviewStatus'].map(id=>$(id).value));}
  clearFile(){ $('importFile').value='';this.pending(); }
  leaveFile(){
    if(!$('importFile').files.length&&!this.noteDirty)return true;
    if(!window.confirm('Ungespeicherte Änderungen an diesem Medium verwerfen?'))return false;
    this.clearFile();this.noteDirty=false;this.render();return true;
  }
  pending(){
    const f=$('importFile').files[0],img=$('pendingImage');
    if(this.fileURL){URL.revokeObjectURL(this.fileURL);this.fileURL=null;}
    $('pendingFile').hidden=!f;img.removeAttribute('src');img.hidden=!f?.type.startsWith('image/');
    if(!img.hidden){this.fileURL=URL.createObjectURL(f);img.src=this.fileURL;}
  }
  focusAsset(id){
    if(!this.info?.inventoryRevision)return;
    for(const k of ['assetSearch','scope','assetType','requirement','availability','productionFilter'])$(k).value='';
    $('sharedOnly').checked=false;this.page=0;this.list();
    const i=this.matches.findIndex(a=>a.id===id);if(i<0)return;
    this.page=Math.floor(i/50);this.list();$('assetList').value=id;this.detail();
  }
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
    const page=this.matches.slice(this.page*50,this.page*50+50);
    options('assetList',page.map(a => [a.id,pretty(a.id)]));
    const grid=$('assetGrid');grid.replaceChildren();
    for(const a of page){
      const tile=node('button',null,'asset-tile'),art=node('span',null,'tile-art'),copy=node('span',this.metadata.data[a.id]?.name||pretty(a.id),'tile-copy');
      const v=a.variants.find(v=>v.available);
      if(v&&a.type==='image'&&this.info.savedRevision){
        const img=node('img');img.alt='';img.loading='lazy';img.src=new URL(v.path,publishedRoot(this.info.savedRevision));art.append(img);
      }else art.textContent=({audio:'♫',model:'◇',font:'Aa'})[a.type]??'▧';
      copy.append(node('small',`${labelOf(a.type)} · ${labelOf(a.availability)}`));tile.append(art,copy);tile.dataset.asset=a.id;
      tile.onclick=()=>{$('assetList').value=a.id;$('assetList').dispatchEvent(new Event('change'));};
      grid.append(tile);
    }
    if(!page.length)grid.append(node('p','Keine Medien gefunden. Ändere die Suche oder die Filter.','empty'));
    $('bulkAssets').replaceChildren(...this.matches.slice(this.page*50,this.page*50+50).map(a=>new Option(a.id,a.id)));
    $('assetCount').textContent = `${this.info.savedRevision?'':'Unvollständige Liste · '}${this.matches.length} ${this.matches.length===1?'Medium':'Medien'}${this.matches.length>50?` · Seite ${this.page+1}`:''}`;
    this.detail();this.onFilter?.();
  }
  detail() {
    const row = this.current(); $('assetDetail').hidden = !row;
    $('mediaPrompt').hidden=!!row;
    for(const tile of $('assetGrid').querySelectorAll('button'))tile.setAttribute('aria-pressed',String(tile.dataset.asset===row?.id));
    if (!row) {this.clearFile();return;}
    if(this.lastAsset!==row.id){this.clearFile();this.lastAsset=row.id;}
    $('assetHeading').textContent=this.metadata.data[row.id]?.name||pretty(row.id);
    $('assetKind').textContent=labelOf(row.type);
    const sceneCount=new Set(row.uses.flatMap(u=>u.scenes)).size;
    $('assetUsage').textContent=sceneCount?`Die Zuordnung gilt für ${sceneCount===1?'eine Szene':`${sceneCount} Szenen`}.`:'Dieses Medium wird noch in keiner Szene verwendet.';
    $('repairCategoryLabel').hidden=row.type!=='unregistered';
    const statuses=this.info.runtimeStatuses??[];
    $('runtimeControl').hidden=!statuses.length||!this.info.registry[row.id];
    options('runtimeStatus',statuses.map(s=>[s,labelOf(s)]));
    $('runtimeStatus').value=this.info.registry[row.id]?.production?.status??'';
    const meta = this.metadata.data[row.id] ?? {};
    $('assetName').value = meta.name ?? ''; $('assetNotes').value = meta.notes ?? ''; $('reviewStatus').value = this.status(row);
    this.noteBase=this.noteValues();
    $('uses').textContent = [row.description,...new Set(row.uses.map(u => `${pretty(u.scene??u.file)} · ${labelOf(u.role)} ${u.width?`${u.width}×${u.height}`:''} ${labelOf(u.state??'')}`))].filter(Boolean).join('\n') || 'Keine Einsatzorte bekannt.';
    options('variant',[...row.variants.map((v,i) => [String(i),`${v.path.split('/').pop()} (${v.language??'alle Sprachen'})`]),[String(row.variants.length),'Weitere Variante']]);
    this.image();
  }
  image() {
    const row = this.current(), v = row?.variants[Number($('variant').value)];
    $('variantLanguage').disabled = !!v; $('variantLanguage').value = v?.language ?? '';
    $('variantLanguageLabel').hidden=!!v;
    const img = $('assetImage');
    inspectMedia(this.info,row,v).catch(e=>{$('imageInfo').textContent=e.message;});
    const url=v?.available&&this.info.savedRevision?new URL(v.path,publishedRoot(this.info.savedRevision)).href:'';
    const audio=$('assetAudio');audio.pause();audio.removeAttribute('src');audio.hidden=true;
    const sample=$('fontSample');sample.hidden=true;
    if(url && row.type==='audio'){audio.src=url;audio.hidden=false;}
    if(url && row.type==='font'){
      const name='studio-'+v.hash.slice(0,12), face=new FontFace(name,`url(${url})`);
      face.load().then(f=>{if(this.current()?.id===row.id){document.fonts.add(f);sample.style.fontFamily=name;sample.hidden=false;}}).catch(()=>{$('imageInfo').textContent='Schrift konnte nicht geladen werden.';});
    }
    if (url && row.type==='image') { img.src = url; img.hidden = false; }
    else { img.removeAttribute('src'); img.hidden = true; $('imageInfo').textContent = 'Keine Datei für die Vorschau.'; }
    if(url && row.type!=='image') $('imageInfo').textContent=`${row.type}: ${v.path}`;
    img.onload = () => {
      const c=document.createElement('canvas');c.width=Math.min(128,img.naturalWidth);c.height=Math.min(128,img.naturalHeight);
      const ctx=c.getContext('2d');ctx.drawImage(img,0,0,c.width,c.height);
      const alpha=ctx.getImageData(0,0,c.width,c.height).data.some((v,i)=>i%4===3&&v<255);
      $('imageInfo').textContent = `${img.naturalWidth} × ${img.naturalHeight} Pixel${alpha?' · mit Transparenz':''}`;
    };
    img.onerror = () => { $('imageInfo').textContent = 'Dieses Bild lässt sich im Browser nicht anzeigen.'; };
  }
}
export function download(name,data) {
  const blob=new Blob([typeof data==='string'?data:JSON.stringify(data,null,2)],{type:name.endsWith('.json')?'application/json':'text/plain'});
  const url=URL.createObjectURL(blob), a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);
}
