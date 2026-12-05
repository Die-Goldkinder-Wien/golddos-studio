import {t} from '../i18n.js';
import {pretty} from '../display.js';

const invoked={'core:run-event':'event','core:dialogue':'dialogue','core:open-view':'view','core:solve':'puzzle'};
const join=(...parts)=>parts.filter(Boolean).join(' › ');

// Ignore disconnected conversation nodes/pages, but include conditional openings
// and all possible replies. This is a plan, not a simulation of one savegame.
function reachable(doc) {
  const found=new Set([doc.entry,...(doc.entries??[]).map(e=>e.to)]);
  for(const id of found){
    const line=doc.nodes?.[id],page=doc.pages?.[id];
    for(const next of [line?.next,...(line?.choices??[]).map(c=>c.next),
      ...(page?.controls??[]).map(c=>c.next),page?.input?.otherwise,...(page?.input?.answers??[]).map(a=>a.next)])
      if(next)found.add(next);
  }
  return found;
}

// Retain the actual definition and Engine call pointer, not just a pair of scene
// IDs. Two clicks (or two replies) leading to the same target are distinct rows.
export function outgoing(book,chapter,scene) {
  const raw=book.get(scene),result=[],active=new Set(),cache=new Map();
  const word=(key,fallback)=>typeof book.table()[key]==='string'?book.table()[key]:fallback;
  const step=i=>t('chapters.stepNumber',{number:Number(i)+1});

  function follow(call,owner,path,route,label) {
    if(call.type==='core:transition'){
      result.push({scene,chapter,owner,path,route,label,destination:call.params.scene,revision:book.info.savedRevision});
    }else if(Object.hasOwn(invoked,call.type))walk(call.params[invoked[call.type]],label);
  }

  function linkedCalls(owner) {
    const doc=book.get(owner),entries=[],name=book.name(owner);
    const visited=doc.nodes||doc.pages?reachable(doc):null;
    for(const [call,role,path] of book.calls(doc)){
      if(role==='condition'||(call.type!=='core:transition'&&!Object.hasOwn(invoked,call.type)))continue;
      const [,section,id,part,index]=path.split('/');
      let label=name,detail;
      if(section==='nodes'||section==='pages'){
        if(!visited.has(id))continue;
        detail=id;
        if(section==='nodes'){
          const line=doc.nodes[id];
          label=join(name,word(line.text,id),part==='choices'?word(line.choices[index].label,line.choices[index].id):t(`conversations.${part}`));
        }else{
          const control=doc.pages[id].controls[index];
          label=join(name,id,word(control.label,control.id));
        }
      }else if(section==='onComplete')label=t('chapters.dialogueEnd',{name});
      const route={view:doc.kind==='dialogue'?'dialogues':'interactions',ref:owner,detail,chapter};
      entries.push({call,path,route,label:join(label,step(path.split('/').at(-1)))});
    }
    return entries;
  }
  function walk(owner,prefix) {
    if(active.has(owner))return;
    active.add(owner);
    if(!cache.has(owner))cache.set(owner,linkedCalls(owner));
    for(const {call,path,route,label} of cache.get(owner))follow(call,owner,path,route,join(prefix,label));
    active.delete(owner);
  }

  // Engine instances overlay the template shallowly. In particular a local
  // action or verbs map replaces the inherited one; don't list both.
  const objects=raw.objects.map(o=>o.entity?{...book.get(o.entity).template,...o}:o);
  const labels=objects.map(o=>word(o.label,o.entity?book.name(o.entity):pretty(o.id))),counts=new Map();
  for(const name of labels)counts.set(name,(counts.get(name)??0)+1);
  for(const [call,role,path] of book.calls({...raw,objects})){
    if(role==='condition')continue;
    const [, ,i,field,verb]=path.split('/'),o=objects[i],instance=raw.objects[i];
    const inherited=instance.entity&&!Object.hasOwn(instance,field);
    const owner=inherited?instance.entity:scene;
    const route=inherited?{view:book.get(owner).category==='character'?'figures':'objects',ref:owner,chapter}:
      {view:'scenes',chapter,scene,object:o.id};
    const name=counts.get(labels[i])>1?`${labels[i]} (${o.id})`:labels[i];
    follow(call,owner,inherited?path.replace(`/objects/${i}/`,'/template/'):path,route,
      field==='verbs'?join(name,word(o.verbs[verb].label,verb)):name);
  }
  for(const [reason,event] of Object.entries(raw.onEnter??{}))walk(event,t(`chapters.${reason}`));
  for(const [id,event] of Object.entries(raw.onObjective??{})){
    const goal=book.get(chapter).objectives?.[id];
    walk(event,t('chapters.goalReached',{name:word(goal?.label,id)}));
  }
  return result;
}
