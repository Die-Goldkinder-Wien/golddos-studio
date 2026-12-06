import {t} from '../i18n.js';
import {pretty} from '../display.js';

const invoked={'core:run-event':'event','core:dialogue':'dialogue','core:open-view':'view','core:solve':'puzzle'};
const isInvocation=(call,role)=>role==='action'&&Object.hasOwn(invoked,call.type);
const word=(book,key,fallback)=>typeof book.table()[key]==='string'?book.table()[key]:fallback;

// Ignore disconnected conversation nodes/pages, but include conditional openings
// and all possible replies. This is a plan, not a simulation of one savegame.
export function reachable(doc) {
  const found=new Set([doc.entry,...(doc.entries??[]).map(e=>e.to)]);
  for(const id of found){
    const line=doc.nodes?.[id],page=doc.pages?.[id];
    for(const next of [line?.next,...(line?.choices??[]).map(c=>c.next),
      ...(page?.controls??[]).map(c=>c.next),page?.input?.otherwise,...(page?.input?.answers??[]).map(a=>a.next)])
      if(next)found.add(next);
  }
  return found;
}

// Test individual Engine calls (including nested leaves), but follow only
// invocations. A history check such as core:visited does not start a dialogue.
// For a usage index visit each linked definition once; for trigger lists keep
// every path from a playable gesture to the trigger.
export function* matchingCalls(book,chapter,roots,match,{once=false}={}) {
  const active=new Set(),cache=new Map();
  function linkedCalls(owner) {
    const doc=book.get(owner),entries=[],name=book.name(owner);
    const visited=doc.nodes||doc.pages?reachable(doc):null;
    for(const [call,role,path] of book.calls(doc)){
      if(!match(call,role)&&!isInvocation(call,role))continue;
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
      else if(section==='hints')labels.push(t('rules.hint'),word(book,doc.hints[id].text,id));
      else if(section==='entries'){
        detail=doc.entries[id].to;labels.push(t('chapters.conditionalEntry',{number:Number(id)+1}),detail);
      }else if(section==='when')labels.push(t('chapters.condition'));
      const step=path.match(/\/(?:steps|effects|before|after|onComplete|success)\/(\d+)(?:\/|$)/);
      if(step)labels.push(t('chapters.stepNumber',{number:Number(step[1])+1}));
      const route={view:doc.kind==='dialogue'?'dialogues':'interactions',ref:owner,detail,chapter};
      entries.push({owner,call,role,path,route,labels});
    }
    return entries;
  }
  function* walk(site,root,via) {
    const {call,role}=site;
    if(call&&match(call,role))yield {root,site,via};
    const next=site.target??(isInvocation(call,role)&&call.params[invoked[call.type]]);
    if(!next||active.has(next))return;
    active.add(next);
    if(!cache.has(next))cache.set(next,linkedCalls(next));
    for(const step of cache.get(next))yield* walk(step,root,[...via,...step.labels]);
    if(!once)active.delete(next);
  }
  for(const root of roots)yield* walk(root,root,[]);
}

export function invocationRefs(book,roots){
  const starts=[...roots];
  // Scene hooks supply a direct target instead of a call.
  const refs=new Set(starts.map(root=>root.target).filter(Boolean));
  for(const {site:{call}} of matchingCalls(book,null,starts,isInvocation,{once:true}))
    refs.add(call.params[invoked[call.type]]);
  return refs;
}

export function* sceneCallRoots(book,chapter,scene) {
  const raw=book.get(scene);
  // Engine instances overlay the template shallowly. In particular a local
  // action or verbs map replaces the inherited one; don't list both.
  const objects=raw.objects.map(o=>o.entity?{...book.get(o.entity).template,...o}:o);
  const labels=objects.map(o=>word(book,o.label,o.entity?book.name(o.entity):pretty(o.id))),counts=new Map();
  for(const name of labels)counts.set(name,(counts.get(name)??0)+1);
  for(const [call,role,path] of book.calls({...raw,objects})){
    const [, ,i,field,verb]=path.split('/'),o=objects[i],instance=raw.objects[i];
    const inherited=instance.entity&&!Object.hasOwn(instance,field);
    const owner=inherited?instance.entity:scene;
    const route=inherited?{view:book.get(owner).category==='character'?'figures':'objects',ref:owner,chapter}:
      {view:'scenes',chapter,scene,object:o.id};
    const name=counts.get(labels[i])>1?`${labels[i]} (${o.id})`:labels[i];
    const names=field==='verbs'?[name,word(book,o.verbs[verb].label,verb)]:[name];
    if(role==='condition')names.push(t(field==='visibleWhen'?'chapters.visibility':'chapters.availability'));
    yield {scene,owner,object:o.id,call,role,route,path:inherited?path.replace(`/objects/${i}/`,'/template/'):path,
      click:field==='action',labels:names};
  }
  for(const [reason,target] of Object.entries(raw.onEnter??{}))yield {scene,target,labels:[t(`chapters.${reason}`)]};
  for(const [id,event] of Object.entries(raw.onObjective??{})){
    const goal=chapter&&book.get(chapter).objectives?.[id];
    yield {scene,target:event,labels:[t('chapters.goalReached',{name:word(book,goal?.label,id)})]};
  }
}
