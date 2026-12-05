import {t} from '../i18n.js';
import {pretty} from '../display.js';

const invoked={'core:run-event':'event','core:dialogue':'dialogue','core:open-view':'view','core:solve':'puzzle'};
const word=(book,key,fallback)=>typeof book.table()[key]==='string'?book.table()[key]:fallback;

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

// Follow only invocations, never references in conditions. Keep the root
// gesture and the source of the actual call so each caller can present them.
export function* matchingActions(book,chapter,roots,...types) {
  const active=new Set(),cache=new Map();
  function linkedCalls(owner) {
    const doc=book.get(owner),entries=[],name=book.name(owner);
    const visited=doc.nodes||doc.pages?reachable(doc):null;
    for(const [call,role,path] of book.calls(doc)){
      if(role!=='action'||(!types.includes(call.type)&&!Object.hasOwn(invoked,call.type)))continue;
      const [,section,id,part,index]=path.split('/');
      let labels=[name],detail;
      if(section==='nodes'||section==='pages'){
        if(!visited.has(id))continue;
        detail=id;
        if(section==='nodes'){
          const line=doc.nodes[id];
          labels.push(word(book,line.text,id),part==='choices'?word(book,line.choices[index].label,line.choices[index].id):t(`conversations.${part}`));
        }else{
          const control=doc.pages[id].controls[index];
          labels.push(id,word(book,control.label,control.id));
        }
      }else if(section==='onComplete')labels=[t('chapters.dialogueEnd',{name})];
      else if(section==='success')labels.push(t('rules.success'));
      labels.push(t('chapters.stepNumber',{number:Number(path.split('/').at(-1))+1}));
      const route={view:doc.kind==='dialogue'?'dialogues':'interactions',ref:owner,detail,chapter};
      entries.push({owner,call,path,route,labels});
    }
    return entries;
  }
  function* walk(site,root,via) {
    const {call}=site;
    if(call&&types.includes(call.type))yield {root,site,via};
    const next=site.event??(call&&Object.hasOwn(invoked,call.type)&&call.params[invoked[call.type]]);
    if(!next||active.has(next))return;
    active.add(next);
    if(!cache.has(next))cache.set(next,linkedCalls(next));
    for(const step of cache.get(next))yield* walk(step,root,[...via,...step.labels]);
    active.delete(next);
  }
  for(const root of roots)yield* walk(root,root,[]);
}

export function* sceneActionRoots(book,chapter,scene) {
  const raw=book.get(scene);
  // Engine instances overlay the template shallowly. In particular a local
  // action or verbs map replaces the inherited one; don't list both.
  const objects=raw.objects.map(o=>o.entity?{...book.get(o.entity).template,...o}:o);
  const labels=objects.map(o=>word(book,o.label,o.entity?book.name(o.entity):pretty(o.id))),counts=new Map();
  for(const name of labels)counts.set(name,(counts.get(name)??0)+1);
  for(const [call,role,path] of book.calls({...raw,objects})){
    if(role!=='action')continue;
    const [, ,i,field,verb]=path.split('/'),o=objects[i],instance=raw.objects[i];
    const inherited=instance.entity&&!Object.hasOwn(instance,field);
    const owner=inherited?instance.entity:scene;
    const route=inherited?{view:book.get(owner).category==='character'?'figures':'objects',ref:owner,chapter}:
      {view:'scenes',chapter,scene,object:o.id};
    const name=counts.get(labels[i])>1?`${labels[i]} (${o.id})`:labels[i];
    yield {scene,owner,call,route,path:inherited?path.replace(`/objects/${i}/`,'/template/'):path,
      click:field==='action',labels:field==='verbs'?[name,word(book,o.verbs[verb].label,verb)]:[name]};
  }
  for(const [reason,event] of Object.entries(raw.onEnter??{}))yield {scene,event,labels:[t(`chapters.${reason}`)]};
  for(const [id,event] of Object.entries(raw.onObjective??{})){
    const goal=book.get(chapter).objectives?.[id];
    yield {scene,event,labels:[t('chapters.goalReached',{name:word(book,goal?.label,id)})]};
  }
}
