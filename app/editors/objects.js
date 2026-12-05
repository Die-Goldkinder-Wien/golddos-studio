import {t,problem} from '../i18n.js';
import {node} from '../display.js';
import {action,input,select,words,mediaChoices,choices,optional} from '../story/form.js';
import {itemSlot} from '../story/inventory.js';
import {callField,describeCall} from './calls.js';
import {thumbnail,visits,usage} from './records.js';

const categories=['object','collectible','area','exit'];
export function propForm(host,book,ref) {
  if(!book.images().length)throw problem('figures.requiresImage');
  const doc=ref&&book.get(ref), template=doc?.template;
  const name=input(host,'name',t('common.name'),ref?book.name(ref):'');
  const category=select(host,'category',t('objects.role'),categories.map(k=>[k,t(`objects.${k}`)]),doc?.category);
  const art=select(host,'asset',t('scene.baseImage'),mediaChoices(book,book.images()),template?.asset);
  const width=input(host,'width',t('common.width'),template?.width??64,{type:'number'});
  const height=input(host,'height',t('common.height'),template?.height??64,{type:'number'});
  const labels=words(host,book,'label',t('dialogue.actionLabel'),{key:template?.label});
  const read=callField(host,book,template?.action,{kinds:['action']});
  return tx=>{
    const id=ref??tx.create('entity',name.value,{template:{}}), entity=tx.update(id), obj=entity.template;
    entity.category=category.value;
    Object.assign(obj,{asset:art.value,width:width.valueAsNumber,height:height.valueAsNumber,
      label:tx.text(id,'label',labels(),obj.label),action:read(tx,id,'action')});
    tx.alias(id,name.value);return {view:'objects',ref:id};
  };
}

export function itemForm(host,book,ref) {
  const item=ref&&book.get(ref);
  const name=words(host,book,'name',t('common.name'),{key:item?.name});
  const desc=words(host,book,'description',t('objects.description'),{key:item?.description,multiline:true});
  const states=input(host,'states',t('objects.states'),(item?.states??[]).join('\n'),{multiline:true,required:false});
  const limit=input(host,'limit',t('objects.limit'),item?.limit??'',{type:'number',required:false});
  Object.assign(limit,{min:1,max:99999,step:1});
  const checks=['transferable','removable'].map(k=>[k,select(host,k,t(`objects.${k}`),[
    ['',t('objects.default')],['true',t('common.yes')],['false',t('common.no')]
  ],item?.[k]==null?'':String(item[k]))]);
  const inspect=callField(optional(host,t('objects.examine')),book,item?.action,{kinds:['action'],nullable:true});
  return tx=>{
    const names=name(), id=ref??tx.create('item',names[book.language],{}), d=tx.update(id);
    d.name=tx.text(id,'name',names,d.name);d.description=tx.text(id,'description',desc(),d.description);
    const values=states.value.split(/\r?\n/).map(s=>s.trim()).filter(Boolean);
    if(values.length)d.states=values;else delete d.states;
    if(limit.value)d.limit=limit.valueAsNumber;else delete d.limit;
    for(const [k,f] of checks){if(f.value)d[k]=f.value==='true';else delete d[k];}
    const a=inspect(tx,id,'inspect');if(a)d.action=a;else delete d.action;
    return {view:'objects',ref:id};
  };
}

// Register a type in chapter inventory and optionally supply it at a specific
// entry. Preserve existing owners, quantities, shared slots and other profiles.
export function inventoryForm(host,book,ref,_,context) {
  const chapter=select(host,'chapter',t('story.chapter'),choices(book,book.game.chapters),context.chapter);
  const profile=select(host,'profile',t('objects.supply'),[]);
  const sync=()=>{
    profile.replaceChildren(new Option(t('objects.noSupply'),''));
    for(const id of book.get(chapter.value).profiles)profile.add(new Option(book.name(id),id));
  };
  chapter.onchange=sync;sync();
  return tx=>{
    const ch=tx.update(chapter.value);
    const shared=Object.values(book.game.sharedItems??{}).includes(ref);
    if(shared&&profile.value)throw problem('objects.sharedSupply');
    const slot=itemSlot(tx,ref,[chapter.value]),inventory=ch.inventory;
    if(profile.value){
      const p=tx.update(profile.value),items=p.items??=[];
      if(!items.some(i=>i.slot===slot&&(i.owner??inventory.player)===inventory.player))items.push({slot});
    }
    return {view:'objects',ref};
  };
}

export function drawObject(body,book,ref,ctl) {
  const d=book.get(ref);
  if(d.kind==='item'){
    body.append(node('p',book.table()[d.description]),action(t('objects.editItem'),()=>ctl.command('item',ref)),
      action(t('objects.inChapter'),()=>ctl.command('inventory',ref)));
    if(d.states?.length)body.append(node('p',`${t('objects.itemStates')}: ${d.states.join(', ')}`));
    usage(body,book,ref,ctl);return;
  }
  body.append(thumbnail(book,d.template.asset),node('p',`${t(`objects.${d.category}`)} · ${describeCall(d.template.action)}`),
    action(t('objects.editProp'),()=>ctl.command('prop',ref)),action(t('story.placeInScene'),()=>ctl.command('placeProp',ref)),
    node('h3',t('story.usedIn')),...visits(book,book.scenesWith(ref),ctl,ref));
}
