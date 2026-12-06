import {t,problem} from '../i18n.js';
import {node} from '../display.js';
import {input,select,group} from '../story/form.js';
import {repeat} from './records.js';
import {sceneFlagUses} from '../story/value-uses.js';

const route=(ref,kind,value)=>({view:'chapters',ref,detail:'values',kind,value});
const resolve=(book,s)=>s?.$ref?book.schema.$defs[s.$ref.split('/').pop()]:s;
const typeNames={integer:'chapters.integer',string:'rules.word',boolean:'chapters.boolean'};
export const valueType=v=>typeof v==='number'?'integer':typeof v;
export const typeName=type=>t(typeNames[type]);
export const flagName=on=>t(on?'chapters.on':'chapters.off');

function identifier(host,book,ref,kind,id){
  const defs=book.get(ref)[kind]??{},existing=id!==undefined;
  if(existing&&!Object.hasOwn(defs,id))throw problem('story.rescan');
  const field=input(host,'key',t('chapters.identifier'),id);
  field.readOnly=existing;
  if(!existing)host.append(node('small',t('chapters.ownerIdHint'),'subtle'));
  return ()=>{
    if(existing)return id;
    const key=field.value;
    if(!new RegExp(book.schema.$defs.slug.pattern).test(key))throw problem('chapters.ownerIdHint');
    if(Object.hasOwn(defs,key))throw problem(kind==='locals'?'scene.duplicateFlag':kind==='flags'?'chapters.duplicateFlag':'chapters.duplicateVariable');
    return key;
  };
}

export function flagsForm(host,book,ref,id,context) {
  const scene=ref.startsWith('scene:'),kind=scene?'locals':'flags';
  if(scene&&!book.schema.$defs.scene.properties.locals)throw problem('editors.unsupported');
  const key=identifier(host,book,ref,kind,id),old=book.get(ref)[kind]?.[id],on=scene?old?.initial??false:!!old;
  const initial=select(host,'initial',t('chapters.initial'),[['false',flagName(false)],['true',flagName(true)]],String(on));
  const restore=scene&&select(host,'restore',t('scene.onReturn'),['retain','reset'].map(value=>[value,t(`scene.${value}`)]),old?.restore);
  if(!scene)host.append(node('p',t('chapters.flagsHint'),'subtle'));
  let remove;
  if(scene&&id!==undefined){
    const label=node('label',null,'check');remove=node('input');remove.type='checkbox';remove.name='remove';
    label.append(remove,node('span',t('scene.removeFlag')));host.append(label);
  }
  return tx=>{
    const k=key(),definition=tx.update(ref);
    if(!scene){definition.flags[k]=initial.value==='true';return route(ref,kind,k);}
    if(remove?.checked){
      const uses=sceneFlagUses(book,ref,context.chapter).get(k);
      if(uses.reads.length||uses.writes.length)throw problem('scene.flagInUse',{name:k});
      delete definition.locals[k];
      if(!Object.keys(definition.locals).length)delete definition.locals;
    }else (definition.locals??={})[k]={initial:initial.value==='true',restore:restore.value};
    return {scene:ref,tab:'flags',value:context.sceneFlag};
  };
}

// No type tag on disk: the primitive in `initial` determines the Engine type.
// Only mount the selected type's controls; keep other input in this dialog
// if the author switches back before saving.
function variableFields(host,type,props,old) {
  const caption=t('chapters.initial');
  if(type==='boolean'){
    const field=select(host,'initial',caption,[['false',t('common.no')],['true',t('common.yes')]],String(old.initial??false));
    return ()=>({initial:field.value==='true'});
  }
  if(type==='string'){
    const field=input(host,'initial',caption,old.initial??'',{multiline:true,required:false});
    const read=props.choices&&repeat(group(host,t('chapters.allowedValues')),old.choices??[],(box,s)=>{
      const choice=input(box,'choice',t('chapters.allowedValue'),s??'',{multiline:true,required:false});
      return ()=>choice.value;
    },t('chapters.addChoice'));
    return ()=>{
      const initial=field.value,choices=read?read():[];
      if(new Set(choices).size!==choices.length)throw problem('chapters.duplicateChoices');
      if(choices.length&&!choices.includes(initial))throw problem('chapters.initialChoice');
      return choices.length?{initial,choices}:{initial};
    };
  }
  const integer=(name,label,required)=>{
    const field=input(host,name,label,old[name]??(required?0:''),{type:'number',required});field.step=1;
    const valid=required?Number.isSafeInteger:Number.isInteger;
    return ()=>{
      if(!required&&field.value==='')return undefined;
      if(!valid(field.valueAsNumber))throw problem('chapters.invalidInteger',{field:label});
      return field.valueAsNumber;
    };
  };
  const start=integer('initial',caption,true),lower=props.min&&integer('min',t('chapters.minimum'),false),
    upper=props.max&&integer('max',t('chapters.maximum'),false);
  return ()=>{
    const initial=start(),min=lower?.(),max=upper?.();
    if(min!==undefined&&max!==undefined&&min>max)throw problem('chapters.invalidRange');
    if(initial<(min??-Infinity)||initial>(max??Infinity))throw problem('chapters.initialRange');
    return {initial,...(min!==undefined&&{min}),...(max!==undefined&&{max})};
  };
}

export function variableForm(host,book,ref,id) {
  const schema=resolve(book,book.schema.$defs.chapter.properties.variables);
  const props=resolve(book,schema?.additionalProperties)?.properties;
  const allowed=[resolve(book,props?.initial)?.type].flat(),types=Object.keys(typeNames).filter(type=>allowed.includes(type));
  if(!types.length)throw problem('editors.unsupported');
  const key=identifier(host,book,ref,'variables',id),old=id!==undefined?book.get(ref).variables[id]:{};
  const type=select(host,'type',t('chapters.valueType'),types.map(k=>[k,typeName(k)]),valueType(old.initial));
  const fields=node('div'),panels=new Map();host.append(fields);
  function show(){
    if(!panels.has(type.value)){
      const box=node('div'),read=variableFields(box,type.value,props,type.value===valueType(old.initial)?old:{});
      panels.set(type.value,{box,read});
    }
    fields.replaceChildren(panels.get(type.value).box);
  }
  type.onchange=show;show();
  return tx=>{
    const k=key(),definition=panels.get(type.value).read();
    (tx.update(ref).variables??={})[k]=definition;
    return route(ref,'variables',k);
  };
}
