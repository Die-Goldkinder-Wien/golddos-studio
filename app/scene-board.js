import {t} from './i18n.js';
import {$,node,pretty,labelOf} from './display.js';
import {publishedRoot} from './workflow.js';

const image=(url,cls)=>{
  const img=node('img',null,cls);img.src=url;img.alt='';img.draggable=false;return img;
};
const geometry={posX:'x',posY:'y',objectWidth:'width',objectHeight:'height',objectLayer:'layer'};
// A design surface in reference-art units, independent of the runtime's camera and playback.
export class SceneBoard {
  constructor({draft,edit,selectMedia,reveal}) {
    Object.assign(this,{draft,edit,selectMedia,reveal});
    $('board').addEventListener('click',e=>{if(!e.target.closest('button')&&this.selection)this.select(null);});
    $('allSceneObjects').onclick=()=>{const id=this.selection;this.select(null);[...$('sceneObjects').children].find(b=>b.dataset.object===id)?.focus();};
    for(const [id,key] of Object.entries(geometry)) $(id).oninput=()=>{
      const input=$(id);
      if(input.value!==''&&input.validity.valid&&Number.isFinite(input.valueAsNumber)&&
        (!['width','height'].includes(key)||input.valueAsNumber>0))this.move({[key]:input.valueAsNumber});
    };
  }
  show(info,entry,file,selected=this.file===file?this.selection:null) {
    this.selection=entry.board.objects.some(o=>o.id===selected)?selected:null;
    this.info=info;this.entry=entry;this.file=file;this.drawn=null;this.draw();
  }
  url(asset) {
    const path=this.entry?.board.paths[asset];
    return path?new URL(path,publishedRoot(this.info.savedRevision)).href:null;
  }
  sceneDoc(){
    const d=this.draft();
    if(d?.base.path!==this.file)return null;
    try {const doc=JSON.parse(d.text);return Array.isArray(doc.objects)?doc:null;}catch{return null;}
  }
  move(coords) {
    const d=this.draft(),doc=this.sceneDoc(),o=doc?.objects.find(v=>v.id===this.selection);
    if(!o || this.info.readOnly || d.external || $('appframe').getAttribute('aria-busy')==='true')return;
    Object.assign(o,coords);this.edit(JSON.stringify(doc,null,2)+(d.text.endsWith('\n')?'\n':''));
  }
  select(id,focus=false) {
    this.selection=id;this.drawn=null;this.draw();this.reveal();
    if(focus)[...$('board').querySelectorAll('button')].find(b=>b.dataset.object===id)?.focus({preventScroll:true});
  }
  draw() {
    const d=this.draft(),text=d?.base.path===this.file?d.text:'';
    const locked=!d || this.info?.readOnly || !!d.external || $('appframe').getAttribute('aria-busy')==='true';
    for(const id of Object.keys(geometry))$(id).disabled=!!locked;
    if(this.drawn===text)return;
    this.drawn=text;
    const board=$('board'),b=this.entry?.board,doc=this.sceneDoc();
    board.replaceChildren();$('sceneObjects').replaceChildren();$('objectArt').replaceChildren();
    $('boardEmpty').hidden=!!b;$('objectPosition').hidden=true;
    if(!b){$('boardEmpty').textContent=t('scene.noPreview');
      $('selectedName').textContent=t('scene.noScene');$('objectCount').textContent='0';$('selectedHint').textContent='';$('boardSize').textContent='';return;}
    const objects=b.objects.map(o=>{
      const raw=doc?.objects.find(v=>v.id===o.id);
      // Geometry only; labels and reusable entity defaults come from the Engine.
      return {...o,...Object.fromEntries(['x','y','width','height','scale','rotation','anchor','asset','layer','depth'].filter(k=>raw&&Object.hasOwn(raw,k)).map(k=>[k,raw[k]]))};
    }).filter(o=>!doc||doc.objects.some(v=>v.id===o.id));
    const selected=objects.find(o=>o.id===this.selection);
    $('sceneObjectList').hidden=!!selected;$('allSceneObjects').hidden=!selected;
    const nameOf=o=>this.info.storyNames?.data.names[o.entity]??pretty(o.id);
    board.style.aspectRatio=`${b.width} / ${b.height}`;
    $('boardSize').textContent=`${b.width} × ${b.height}`;$('objectCount').textContent=objects.length;
    const plane=(o,type)=>{
      const obj=type==='object',el=node(obj?'button':'div',null,'plane'+(obj?' sprite':''));
      const [u,v]=obj?(o.anchor??[.5,1]):[0,0],w=o.width,h=o.height;
      const pos=(x,y)=>{el.style.left=`${100*(x-u*w)/b.width}%`;el.style.top=`${100*(y-v*h)/b.height}%`;};
      pos(o.x,o.y);el.style.width=`${100*w/b.width}%`;el.style.height=`${100*h/b.height}%`;
      el.style.transformOrigin=`${100*u}% ${100*v}%`;el.style.transform=`rotate(${o.rotation??0}deg) scale(${o.scale??1})`;
      const url=this.url(o.frame?.asset??o.asset);
      if(url){
        const img=image(url);el.append(img);
        if(o.frame?.rect){const [x,y,sw,sh]=o.frame.rect;el.style.overflow='hidden';img.onload=()=>{
          Object.assign(img.style,{position:'absolute',width:`${100*img.naturalWidth/sw}%`,height:`${100*img.naturalHeight/sh}%`,left:`${-100*x/sw}%`,top:`${-100*y/sh}%`});};}
      }else el.classList.add('missing-art');
      if(obj){
        const name=nameOf(o);el.dataset.object=o.id;el.title=name;el.setAttribute('aria-label',t('scene.selectObject',{name}));el.setAttribute('aria-pressed',String(o.id===this.selection));
        el.onclick=()=>this.select(o.id,true);
        let drag;
        el.onpointerdown=e=>{
          if(!e.isPrimary||e.button!==0||!doc||this.info.readOnly||this.draft()?.external||$('appframe').getAttribute('aria-busy')==='true')return;
          const r=board.getBoundingClientRect();drag={x:e.clientX,y:e.clientY,r};el.setPointerCapture(e.pointerId);
        };
        const delta=e=>({x:Math.round((e.clientX-drag.x)*b.width/drag.r.width),y:Math.round((e.clientY-drag.y)*b.height/drag.r.height)});
        el.onpointermove=e=>{if(drag){const p=delta(e);pos(o.x+p.x,o.y+p.y);}};
        el.onpointercancel=()=>{drag=null;pos(o.x,o.y);};
        el.onpointerup=e=>{
          if(!drag)return;
          const p=delta(e);drag=null;if(!p.x&&!p.y)return;
          this.selection=o.id;this.move({x:o.x+p.x,y:o.y+p.y});this.reveal();
          // A drag may synthesize a click on the artboard after the handle was redrawn.
          board.addEventListener('click',event=>event.stopImmediatePropagation(),{capture:true,once:true,signal:AbortSignal.timeout(100)});
        };
      }
      board.append(el);
    };
    plane({x:0,y:0,width:b.width,height:b.height,asset:b.background},'background');
    const stack=[...b.layers.map(o=>({o,type:'layer'})),...objects.map(o=>({o,type:'object'}))];
    stack.sort((a,c)=>(a.o.layer??0)-(c.o.layer??0)||(a.type==='object')-(c.type==='object')||(a.o.depth??a.o.y)-(c.o.depth??c.o.y));
    for(const {o,type} of stack)plane(o,type);
    for(const o of objects){
      const chip=node('button',null,'menu-entry');chip.dataset.object=o.id;chip.setAttribute('aria-pressed',String(this.selection===o.id));
      const url=this.url(o.asset);if(url){const img=image(url);img.className='art-thumb';chip.append(img);}
      chip.append(node('span',nameOf(o)));chip.onclick=()=>{this.select(o.id);$('allSceneObjects').focus();};$('sceneObjects').append(chip);
    }
    if(!objects.length)$('sceneObjects').append(node('p',t('scene.empty'),'subtle'));
    $('selectedName').textContent=selected?nameOf(selected):t('scene.artwork');
    $('selectedHint').textContent=selected?t('scene.objectHint'):t('scene.sceneHint');
    $('objectPosition').hidden=!selected;
    $('appearanceTools').hidden=!selected;
    $('promoteProp').hidden=$('promoteObject').hidden=!selected||!!selected.entity||!this.info.characterTemplates;
    $('editObjectFigure').hidden=!selected?.entity;
    $('editObjectFigure').textContent=t(selected?.character?'scene.openTemplate':'editors.openObject');
    $('openEncounter').hidden=!selected?.encounter;
    $('openEncounter').textContent=t(selected?.encounter?.startsWith('dialogue:')?'editors.openDialogue':'editors.openInteraction');
    if(selected){for(const [id,k] of Object.entries(geometry)){
      const value=selected[k]??0;if($(id)!==document.activeElement||Number($(id).value)!==value)$(id).value=value;
    }}
    const uses=new Map(),secondary=new Map();
    const add=(id,role)=>{if(id&&!uses.has(id))uses.set(id,role);};
    if(selected){
      const source=`${this.entry.scene}/${selected.id}`;
      const scoped=this.info.assets.map(row=>({id:row.id,uses:row.uses.filter(u=>u.source===source)})).filter(a=>a.uses.length);
      for(const [state,clip] of Object.entries(selected.states??{})){
        const parts=scoped.filter(a=>a.uses.some(u=>u.animation===clip));
        const main=parts.find(a=>a.id===clip.replace(/^animation:/,'asset:'))??parts.find(a=>a.id===selected.asset)??parts.find(a=>a.uses.some(u=>u.role==='frame'));
        if(main)add(main.id,pretty(state));
      }
      add(selected.asset,t('scene.baseImage'));
      for(const a of scoped)if(!uses.has(a.id))secondary.set(a.id,labelOf(a.uses[0].role));
    }else{
      add(b.background,t('labels.background'));for(const l of b.layers)add(l.asset,t('labels.layer'));
    }
    const artLink=(id,role)=>{
      const btn=node('button',null,'art-link'),row=this.info.assets.find(a=>a.id===id),url=row?.type==='image'?this.url(id):null,txt=node('span',pretty(id)),caption=node('small',role);
      txt.append(caption);if(url)btn.append(image(url,'art-thumb'));btn.append(txt);btn.title=t('scene.openMedia',{name:pretty(id)});
      btn.onclick=()=>this.selectMedia(id);return btn;
    };
    for(const [id,role] of uses)$('objectArt').append(artLink(id,role));
    if(secondary.size){
      const group=node('details',null,'fold');group.append(node('summary',t('scene.moreLayers',{count:secondary.size})));
      for(const [id,role] of secondary)group.append(artLink(id,role));$('objectArt').append(group);
    }
  }
}
