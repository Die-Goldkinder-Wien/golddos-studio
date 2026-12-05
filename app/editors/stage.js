import {t,problem} from '../i18n.js';
import {node} from '../display.js';
import {input,select,optional,group,toggleGroup,mediaChoices,sceneUses} from '../story/form.js';
import {findObject} from '../story/figures.js';
import {unique,slug} from '../story/change-set.js';
import {conditionField} from './calls.js';
import {repeat} from './records.js';

function numbers(host,keys,values,prefix=''){
  const box=node('div',null,'form-grid');host.append(box);
  const fields=keys.map((key,i)=>input(box,prefix+key,t(`stage.${key}`),values[i],{type:'number'}));
  return ()=>fields.map(f=>f.valueAsNumber);
}

export function hitForm(host,book,scene,id){
  sceneUses(host,book,scene);
  const obj=book.get(scene).objects.find(o=>o.id===id), base=obj.entity?book.get(obj.entity).template:{};
  const fields=book.schema.$defs.objectFields?.properties??book.schema.$defs.object.properties;
  const original=obj.region, r=original??base.region, w=obj.width??base.width,h=obj.height??base.height;
  const shape=select(host,'shape',t('stage.shape'),[['',t('objects.default')],['rect',t('stage.rect')],['polygon',t('stage.polygon')]],
    !original?'':original.polygon?'polygon':'rect');
  const rect=group(host), readRect=numbers(rect,['x','y','width','height'],[r?.x??0,r?.y??0,r?.width??w,r?.height??h]);
  const polygon=group(host),points=repeat(polygon,r?.polygon??[[0,0],[w,0],[0,h]],(el,p)=>numbers(el,['x','y'],p??[0,0]),t('stage.addPoint'),{ordered:true});
  shape.onchange=()=>{toggleGroup(rect,shape.value==='rect');toggleGroup(polygon,shape.value==='polygon');};shape.onchange();
  const available=fields.when&&conditionField(optional(host,t('stage.available')),book,obj.when,true);
  const visible=fields.visibleWhen&&conditionField(optional(host,t('stage.visible')),book,obj.visibleWhen,true);
  let approach,pos;
  if(fields.approach){
    const box=optional(host,t('stage.approach'));
    approach=select(box,'approach',t('stage.approach'),[['',t('objects.default')],['set',t('stage.usePoint')]],obj.approach?'set':'');
    const values=group(box);pos=numbers(values,['x','y','reach'],[...(obj.approach?.point??[obj.x,obj.y]),obj.approach?.reach??0]);
    approach.onchange=()=>toggleGroup(values,!!approach.value);approach.onchange();
  }
  return tx=>{
    const o=findObject(tx,scene,id);
    if(shape.value==='rect'){const [x,y,width,height]=readRect();o.region={x,y,width,height};}
    else if(shape.value==='polygon')o.region={polygon:points()};else delete o.region;
    for(const [k,reader] of [['when',available],['visibleWhen',visible]])if(reader){
      const cond=reader(tx,scene,`${id}.${k}`);if(cond)o[k]=cond;else delete o[k];
    }
    if(approach){if(approach.value){const [x,y,reach]=pos();o.approach={point:[x,y],reach};}else delete o.approach;}
    return {scene,object:id};
  };
}

// Keep unexposed entry positions intact; these are per-visit coordinates,
// never edits to the location that another scene might also use.
export function sceneSpace(host,book,d){
  const schema=book.schema.$defs.scene.properties;
  const entries=schema.entries&&repeat(optional(host,t('stage.entrances')),Object.entries(d.entries??{}),(el,entry)=>{
    const [id,old]=entry??[],name=input(el,'entrance',t('stage.entrance'),id??'');name.readOnly=!!id;
    const left=input(el,'camera',t('stage.camera'),old?.cameraLeft??'',{type:'number',required:false});left.min=0;
    const positions=d.objects.length&&repeat(optional(el,t('stage.entryPositions')),Object.entries(old?.positions??{}),(host,entry)=>{
      const [object,point]=entry??[];
      const pick=select(host,'entryObject',t('common.name'),d.objects.map(o=>[o.id,o.id]),object);
      const read=numbers(host,['x','y'],point??[0,0],'entry');
      return ()=>[pick.value,read()];
    },t('stage.addPosition'));
    return ()=>({id:id??slug(name.value),old,left:left.value,positions:positions?positions():[]});
  },t('stage.addEntrance'));
  let walker,read,art;
  if(schema.walker){
    const box=optional(host,t('stage.walker')), old=d.walker,loc=book.get(d.location);
    walker=select(box,'walker',t('stage.walker'),[['',t('common.none')],['show',t('stage.visibleWalker')]],old?'show':'');
    const form=group(box);
    art=select(form,'walkerArt',t('scene.baseImage'),mediaChoices(book,book.images()),old?.asset);
    const start=numbers(form,['x','y'],old?.start??[0,0],'start');
    const bounds=numbers(form,['x','y','width','height'],old?.bounds??[0,0,loc.width,loc.height],'bounds');
    const size=numbers(form,['width','height','speed'],[old?.width??64,old?.height??100,old?.speed??140],'walker');
    read=()=>{const [width,height,speed]=size();return {...old,asset:art.value,start:start(),bounds:bounds(),width,height,speed};};
    walker.onchange=()=>toggleGroup(form,!!walker.value);walker.onchange();
  }
  return scene=>{
    if(entries){
      const mapped=Object.create(null),used=new Set(Object.keys(d.entries??{}));
      for(const row of entries()){
        const key=row.old?row.id:unique(row.id,k=>used.has(k));used.add(key);
        const val={...row.old};if(row.left==='')delete val.cameraLeft;else val.cameraLeft=Number(row.left);
        if(row.positions.length){
          const positions=Object.fromEntries(row.positions);
          if(Object.keys(positions).length!==row.positions.length)throw problem('stage.duplicatePosition');
          val.positions=positions;
        }else delete val.positions;
        mapped[key]=val;
      }
      if(Object.keys(mapped).length)scene.entries=mapped;else delete scene.entries;
    }
    if(walker){if(walker.value)scene.walker=read();else delete scene.walker;}
  };
}
