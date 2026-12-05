// Isolated media inspection only; world composition and interactions stay in the Engine tab.
import {publishedRoot} from './workflow.js';
import {t,present} from './i18n.js';
const $=id=>document.getElementById(id);
let generation=0,model,frameTimer;
export async function inspectMedia(info,row,variant) {
  const seq=++generation;
  clearTimeout(frameTimer); model?.dispose();model=null;
  $('modelTools').hidden=$('animationTools').hidden=true;
  if (!row || !variant?.available || !info.savedRevision) return;
  const base=publishedRoot(info.savedRevision);
  if (row.type==='model') {
    const blob=await (await fetch(new URL(variant.path,base))).blob();
    const {sceneModels}=await import('./web/engine/models.js');
    let viewer;
    const draw=()=>{
      if(seq!==generation||!viewer)return;
      const canvas=$('modelCanvas'),ctx=canvas.getContext('2d');
      const img=viewer.image({asset:row.id},canvas.width,canvas.height,{yaw:Number($('yaw').value),zoom:Number($('zoom').value)});
      ctx.clearRect(0,0,canvas.width,canvas.height);
      if(img)ctx.drawImage(img,0,0);
      present($('imageInfo'),()=>t('media.modelInfo',{size:blob.size,status:viewer.status()}));
    };
    viewer=await sceneModels(new Map([[row.id,{id:row.id,category:'model',blob}]]),draw);
    if(seq!==generation){viewer?.dispose();return;}
    model=viewer;$('modelTools').hidden=false;$('yaw').oninput=$('zoom').oninput=draw;draw();
  }
  const clips=[...new Set(row.uses.map(u=>u.animation).filter(Boolean))];
  if (!clips.length || seq!==generation) return;
  $('animationTools').hidden=false;
  $('clips').replaceChildren(...clips.map(id=>new Option(id,id)));
  $('playClip').onclick=async()=>{
    clearTimeout(frameTimer);
    const id=$('clips').value,path=info.candidate.manifest.definitions[id];
    const clip=await(await fetch(new URL(path,base))).json();
    let i=0;
    function show(){
      if(seq!==generation)return;
      const f=clip.frames[i],ids=[f.asset,...(f.parts??[]).map(p=>p.asset)].filter(Boolean);
      $('frameParts').replaceChildren(...ids.map(id=>{
        const el=document.createElement('img'),asset=info.assets.find(a=>a.id===id);
        const v=asset?.variants.find(v=>v.available);el.alt=id;
        if(v)el.src=new URL(v.path,base).href;
        if(f.rect&&id===f.asset)el.style.objectViewBox=`xywh(${f.rect.map(n=>n+'px').join(' ')})`;
        return el;
      }));
      $('frameNumber').textContent=`${i+1}/${clip.frames.length} · ${f.ms} ms${f.marker?' · '+f.marker:''}`;
      if(++i<clip.frames.length)frameTimer=setTimeout(show,f.ms);
    }
    show();
  };
}
