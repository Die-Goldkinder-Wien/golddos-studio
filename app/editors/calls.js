// Native action/condition fields from the installed catalogue. Each reader
// builds into the current ChangeSet; opening or changing a form never writes.
import {t,problem} from '../i18n.js';
import {node} from '../display.js';
import {input,select,choices,words,group,optional} from '../story/form.js';
import {repeat} from './records.js';

const captions=id=>t(`rules.${id.replace('core:','')}`,{},id);
export const describeCall=call=>call?captions(call.type):t('common.none');
const props=(book,s)=>s?.$ref?book.schema.$defs[s.$ref.split('/').pop()]:s;
const kinds=['dialogue','scene','event','puzzle','view'];
let listId=0;

function suggestions(book,key,chapter,type,scene){
  const chapters=chapter?[chapter]:book.game.chapters.map(r=>book.get(r)),scenes=(chapter?.scenes??book.refs('scene')).map(r=>book.get(r));
  const keys=(docs,get)=>docs.flatMap(d=>Object.keys(get(d)??{}));
  switch(key){
    case 'key':
      if(['core:flag','core:set-flag'].includes(type))return keys(chapters,c=>c.flags);
      if(['core:local','core:set-local'].includes(type))return keys(scene?[scene]:scenes,s=>s.locals);
      if(['core:value','core:write','core:add','core:reset-value'].includes(type))return keys([book.game,...chapters],d=>d.variables);
      return [...keys(chapters,c=>c.flags),...keys(scenes,s=>s.locals),...keys([book.game,...chapters],d=>d.variables)];
    case 'slot':return [...keys(chapters,c=>c.inventory?.slots),...Object.keys(book.game.sharedItems??{})];
    case 'owner':case 'to':return keys(chapters,c=>c.inventory?.owners);
    case 'objective':return keys(chapters,c=>c.objectives);
    case 'target':return scenes.flatMap(s=>s.objects.map(o=>o.id));
    case 'state':return [...book.refs('item').flatMap(r=>book.get(r).states??[]),
      ...keys(book.refs('entity').map(r=>book.get(r)),d=>d.template.sprite?.states)];
    default:return [];
  }
}

function paramField(host,book,k,s,required,value,chapter,callType,scene) {
  const caption=t(`rules.param-${k}`,{},k), empty=required?[]:[['',t('common.none')]];
  if(k==='text'){
    // A formatted/plural message remains a reference to its full translation.
    if(value && book.languages.some(tag=>typeof book.table(tag)[value]==='object')){
      host.append(node('p',t('rules.formatted',{key:value}),'subtle'));return ()=>value;
    }
    const read=words(host,book,'message',caption,{key:value,multiline:true});
    return (tx,ref,path)=>tx.text(ref,path,read(),value);
  }
  if(k==='args'){
    if(!value)return ()=>undefined;
    // Keep placeholder names and formatting; only change the state binding.
    const bindings=Object.entries(value).map(([name,arg])=>{
      const box=group(host,t('rules.argument',{name}));
      const scope=select(box,'scope.'+name,t('rules.param-scope'),['chapter','global'].map(v=>[v,t(`rules.option-${v}`)]),arg.scope);
      const key=input(box,'key.'+name,t('rules.param-key'),arg.key);
      return ()=>[name,{...arg,scope:scope.value,key:key.value}];
    });
    return ()=>Object.fromEntries(bindings.map(read=>read()));
  }
  if(k==='conditions'||k==='actions'){
    const options=k==='conditions'?{kinds:['condition'],initial:'core:flag'}:{types:['core:focus','core:animate','core:effect','core:sound']};
    const read=repeat(host,value??[null,null],(box,call)=>callField(box,book,call,{...options,chapter,scene}),t('rules.addStep'),{ordered:true});
    return (tx,ref,path)=>read(tx,ref,path);
  }
  if(k==='condition')return callField(host,book,value,{kinds:['condition'],initial:'core:flag',chapter,scene});
  const schema=props(book,s);
  const refs=k=>chapter&&k==='scene'?chapter.scenes:chapter&&k==='puzzle'?chapter.puzzles??[]:book.refs(k);
  let opts=kinds.includes(k)?choices(book,refs(k)):k==='asset'?book.info.assets.filter(a=>a.type==='audio').map(a=>[a.id,a.id.slice(6)]):null;
  if(schema.enum)opts=schema.enum.map(v=>[v,t(`rules.option-${v}`,{},v)]);
  if(schema.type==='boolean')opts=[['true',t('common.yes')],['false',t('common.no')]];
  if(opts){
    const f=select(host,k,caption,[...empty,...opts],value==null?'':String(value));
    f.required=required;
    return ()=>!f.value?undefined:schema.type==='boolean'?f.value==='true':f.value;
  }
  const typed=Array.isArray(schema.type);
  const type=typed&&select(host,`${k}Type`,t('rules.valueType'),[['string',t('rules.word')],['number',t('rules.number')],['boolean',t('rules.boolean')]],typeof value);
  const numeric=['integer','number'].includes(schema.type);
  const f=input(host,k,caption,value??'',{required,type:numeric?'number':'text'});
  if(numeric){
    if(schema.minimum!=null)f.min=schema.minimum;if(schema.maximum!=null)f.max=schema.maximum;
    if(schema.type==='integer')f.step=1;
  }else if(!typed){
    const options=[...new Set(suggestions(book,k,chapter,callType,scene))];
    if(options.length){
      const list=node('datalist');list.id=`call-options-${++listId}`;
      options.forEach(s=>list.append(new Option(s,s)));host.append(list);f.setAttribute('list',list.id);
    }
  }
  if(type){
    const boolean=select(host,`${k}Bool`,caption,[['true',t('common.yes')],['false',t('common.no')]],String(value));
    const sync=()=>{boolean.parentElement.hidden=boolean.disabled=type.value!=='boolean';f.parentElement.hidden=f.disabled=type.value==='boolean';f.type=type.value==='number'?'number':'text';f.required=required&&type.value==='number';};
    type.onchange=sync;sync();
    return ()=>type.value==='boolean'?boolean.value==='true':type.value==='number'?f.valueAsNumber:f.value;
  }
  return ()=>f.value===''?undefined:numeric?f.valueAsNumber:f.value.trim();
}

export function callField(host,book,original,{kinds:allowed=['effect','action'],types,initial='core:feedback',nullable=false,chapter,scene}={}) {
  const caps=book.info.capabilities.filter(c=>types?types.includes(c.id):allowed.includes(c.kind));
  const entries=caps.map(c=>[c.id,captions(c.id)]);
  if(original&&!caps.some(c=>c.id===original.type))entries.push([original.type,captions(original.type)]);
  if(nullable)entries.unshift(['',t('common.none')]);
  const selectType=select(host,'type',t(allowed.length===1&&allowed[0]==='condition'?'rules.condition':'rules.action'),entries,
    original?.type??(nullable?'':initial));
  const fields=node('div');host.append(fields);
  let readers=[];
  function show(){
    fields.replaceChildren();readers=[];
    const cap=caps.find(c=>c.id===selectType.value);
    if(!cap)return;
    const params=original?.type===cap.id?original.params:{};
    const schema=book.schema.$defs[cap.parameters.$ref.split('/').pop()];
    for(const [k,s] of Object.entries(schema.properties??{})){
      readers.push([k,paramField(fields,book,k,s,!!schema.required?.includes(k),params[k],chapter,cap.id,scene)]);
    }
  }
  selectType.onchange=show;show();
  return (tx,ref,path,index=0)=>{
    const type=selectType.value;
    if(!type){if(nullable)return undefined;throw problem('dialogue.chooseAction');}
    if(!caps.some(c=>c.id===type))return structuredClone(original);
    const params=original?.type===type?{...original.params}:{};
    for(const [k,read] of readers){
      const value=read(tx,ref,`${path}.${index}.${k}`);
      if(value===undefined)delete params[k];else params[k]=value;
    }
    // Inline condition drafts can read their (possibly unfinished) parameters
    // without a transaction. Register their capabilities at the actual Save.
    tx?.capability(type);return {type,params};
  };
}

export const conditionField=(host,book,original,nullable=false,chapter,scene)=>callField(host,book,original,{kinds:['condition'],initial:'core:flag',nullable,chapter,scene});

export function stepFields(host,book,steps,{effects=false}={}) {
  return repeat(host,steps??[null],(el,step)=>{
    const read=callField(el,book,step,{kinds:effects?['effect']:['effect','action']});
    const when=!effects&&conditionField(optional(el,t('rules.onlyWhen')),book,step?.when,true);
    return (tx,ref,path,i)=>{
      const result=read(tx,ref,path,i),cond=when&&when(tx,ref,`${path}.${i}.when`);
      if(cond)result.when=cond;return result;
    };
  },t('rules.addStep'),{ordered:true});
}
