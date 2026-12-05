import {t,problem} from '../i18n.js';
import {node} from '../display.js';
import {action,input,select,mediaChoices} from '../story/form.js';
import {repeat,assetURL,usage} from './records.js';

export function animationForm(host,book,ref) {
  if(!book.images().length)throw problem('figures.requiresImage');
  const name=input(host,'name',t('common.name'),ref?book.name(ref):'');
  const read=repeat(host,ref?book.get(ref).frames:[null],(el,frame)=>{
    const asset=select(el,'frameImage',t('scene.baseImage'),mediaChoices(book,book.images()),frame?.asset);
    const ms=input(el,'frameDuration',t('editors.duration'),frame?.ms??160,{type:'number'});
    Object.assign(ms,{min:16,max:10000,step:1});
    return ()=>({...frame,asset:asset.value,ms:ms.valueAsNumber});
  },t('editors.addFrame'),{ordered:true});
  return tx=>{
    const frames=read();
    if(!frames.length)throw problem('editors.needFrame');
    const id=ref??tx.create('animation',name.value,{});
    tx.update(id).frames=frames;tx.alias(id,name.value);
    return {view:'clips',ref:id};
  };
}

// An explicit, finite preview. Crop sprite sheets and overlay cutout parts in
// the same local coordinate space as the figure. No ticker survives navigation.
export function clipPreview(body,book,id,size={}) {
  const frames=book.get(id).frames, cache=new Map(), canvas=node('canvas',null,'clip-preview');
  canvas.setAttribute('aria-label',book.name(id));
  const status=node('small'), play=action(t('editors.playMotion'),()=>render(true));
  status.setAttribute('role','status');body.append(canvas,play,status);
  const load=asset=>{
    if(!cache.has(asset))cache.set(asset,(async()=>{
      const url=assetURL(book,asset);
      if(!url)throw Error();
      const img=new Image();img.src=url;await img.decode();return img;
    })());
    return cache.get(asset);
  };
  let version=0;
  async function render(playing){
    const token=++version;
    if(playing)play.disabled=true;
    try {
      for(const frame of frames){
        const [img,...parts]=await Promise.all([load(frame.asset),...(frame.parts??[]).map(p=>load(p.asset))]);
        if(token!==version||!canvas.isConnected||!canvas.getClientRects().length)return;
        const rect=frame.rect??[0,0,img.width,img.height];
        const w=size.width??rect[2],h=size.height??rect[3],scale=Math.min(320/w,200/h);
        canvas.width=Math.max(1,Math.round(w*scale)); canvas.height=Math.max(1,Math.round(h*scale));
        const ctx=canvas.getContext('2d');ctx.scale(canvas.width/w,canvas.height/h);ctx.drawImage(img,...rect,0,0,w,h);
        (frame.parts??[]).forEach((p,i)=>{
          ctx.save();ctx.translate(p.x,p.y);ctx.rotate((p.rotation??0)*Math.PI/180);
          ctx.drawImage(parts[i],...(p.rect??[0,0,parts[i].width,parts[i].height]),0,0,p.width,p.height);ctx.restore();
        });
        if(!playing)break;
        await new Promise(resolve=>setTimeout(resolve,frame.ms));
      }
    }catch{status.textContent=t('story.noImage');}
    finally{if(token===version)play.disabled=false;}
  }
  render(false);
}

export function drawAnimation(body,book,ref,ctl) {
  body.append(action(t('editors.editClip'),()=>ctl.command('animation',ref)));
  clipPreview(body,book,ref);
  body.append(node('p',t('editors.frames',{count:book.get(ref).frames.length})));
  usage(body,book,ref,ctl);
}
