import {t} from '../i18n.js';
import {node} from '../display.js';
import {action,input,select,words,group,toggleGroup,optional} from '../story/form.js';
import {unique} from '../story/change-set.js';
import {ensureControls} from '../story/encounters.js';
import {row,usage,repeat} from './records.js';
import {conditionField,stepFields} from './calls.js';

const lineName=(book,id,line)=>`${id} · ${String(book.table()[line.text]??'').slice(0,55)}`;
const lineChoices=(book,doc)=>Object.entries(doc.nodes).map(([id,line])=>[id,lineName(book,id,line)]);
const optionalSection=(host,key)=>optional(host,t(key));

function writeRole(tx,names,ref) {
  const id=ref??tx.create('speaker',names[tx.book.language],{});
  const speaker=tx.update(id);speaker.name=tx.text(id,'name',names,speaker.name);return id;
}
export function speakerForm(host,book,ref) {
  const names=words(host,book,'roleName',t('figures.speakerName'),{key:ref&&book.get(ref).name});
  return tx=>({view:'dialogues',ref:writeRole(tx,names(),ref)});
}

function speech(host,book,line) {
  const roles=book.refs('speaker').map(ref=>{
    const figures=book.characters().filter(id=>book.speakerOf(id)===ref).map(id=>book.name(id));
    const role=book.name(ref), label=[...new Set([...figures,role])].join(' · ');
    return [ref,label];
  });
  const who=select(host,'speaker',t('dialogue.speaker'),[...roles,['new',t('characters.createRole')]],line?.speaker);
  const fresh=group(host), names=words(fresh,book,'roleName',t('figures.speakerName'));
  who.onchange=()=>toggleGroup(fresh,who.value==='new');who.onchange();
  const text=words(host,book,'line',t('conversations.line'),{key:line?.text,multiline:true});
  return (tx,ref,id)=>({
    ...line,speaker:who.value==='new'?writeRole(tx,names()):who.value,
    text:tx.text(ref,id,text(),line?.text)
  });
}

export function dialogueForm(host,book,ref) {
  const doc=ref&&book.get(ref);
  const name=input(host,'name',t('common.name'),ref?book.name(ref):'');
  const start=doc&&select(host,'entry',t('conversations.start'),lineChoices(book,doc),doc.entry);
  const first=!doc&&speech(host,book);
  const entries=doc&&book.schema.$defs.dialogue.properties.entries&&repeat(optionalSection(host,'conversations.openings'),doc.entries??[],(box,entry)=>{
    const cond=conditionField(box,book,entry?.when);
    const to=select(box,'to',t('conversations.start'),lineChoices(book,doc),entry?.to);
    return (tx,owner,path,i)=>({when:cond(tx,owner,path,i),to:to.value});
  },t('conversations.addOpening'),{ordered:true});
  return tx=>{
    const id=ref??tx.create('dialogue',name.value,{nodes:{}}), target=tx.update(id);
    target.entry=start?start.value:'line-1';
    if(first)target.nodes[target.entry]=first(tx,id,target.entry);
    if(entries){const list=entries(tx,id,'entry');if(list.length)target.entries=list;else delete target.entries;}
    tx.alias(id,name.value);ensureControls(tx);
    return {view:'dialogues',ref:id,detail:target.entry};
  };
}

export function lineForm(host,book,ref,{id,append}) {
  const doc=book.get(ref),source=doc.nodes[id];
  const nextId=append?unique('line',k=>Object.hasOwn(doc.nodes,k)):id;
  const read=speech(host,book,append?null:source);
  const next=(!source.choices||append)&&select(host,'next',t('conversations.next'),
    [['',t('conversations.end')],...lineChoices(book,doc)],source.next??'');
  const supports=book.schema.$defs.dialogue.properties.nodes.additionalProperties.properties;
  const sequences=['before','after'].filter(k=>supports[k]).map(k=>[k,stepFields(optionalSection(host,`conversations.${k}`),book,(!append&&source[k])||[])]);
  return tx=>{
    const target=tx.update(ref),line=read(tx,ref,nextId);
    if(next){
      if(next.value)line.next=next.value;else delete line.next;
    }
    if(append)target.nodes[id].next=nextId;
    for(const [k,reader] of sequences){const steps=reader(tx,ref,`${nextId}.${k}`);if(steps.length)line[k]=steps;else delete line[k];}
    target.nodes[nextId]=line;
    return {view:'dialogues',ref,detail:nextId};
  };
}

export function replyForm(host,book,ref,{id,index}) {
  const doc=book.get(ref),line=doc.nodes[id],old=line.choices?.[index];
  const labels=words(host,book,'reply',t('conversations.reply'),{key:old?.label});
  if(line.next)host.append(node('p',t('conversations.replacesNext'),'subtle'));
  const dest=select(host,'destination',t('conversations.afterReply'),[['',t('conversations.end')],
    ['+new',t('conversations.newLine')],...lineChoices(book,doc)],old?old.next??'':line.next??'+new');
  const fresh=group(host), read=speech(fresh,book);
  dest.onchange=()=>toggleGroup(fresh,dest.value==='+new');dest.onchange();
  const condition=conditionField(optionalSection(host,'rules.onlyWhen'),book,old?.when,true);
  const steps=stepFields(optionalSection(host,'rules.steps'),book,old?.steps??[]);
  return tx=>{
    const d=tx.update(ref),node=d.nodes[id],list=node.choices??=[];
    const key=old?.id??unique('reply',k=>list.some(c=>c.id===k));
    const reply={...old,id:key,label:tx.text(ref,`${id}.${key}`,labels(),old?.label)};
    const cond=condition(tx,ref,`${id}.${key}.when`),seq=steps(tx,ref,`${id}.${key}.steps`);
    if(cond)reply.when=cond;else delete reply.when;
    if(seq.length)reply.steps=seq;else delete reply.steps;
    if(dest.value==='+new'){
      reply.next=unique('line',k=>Object.hasOwn(d.nodes,k));d.nodes[reply.next]=read(tx,ref,reply.next);
    }else if(dest.value)reply.next=dest.value;else delete reply.next;
    if(old)list[index]=reply;else list.push(reply);
    delete node.next;
    return {view:'dialogues',ref,detail:id};
  };
}

export function drawDialogue(body,book,ref,ctl) {
  const doc=book.get(ref);
  if(doc.kind==='speaker'){
    body.append(action(t('characters.editRole'),()=>ctl.command('speaker',ref)));
    for(const id of book.characters().filter(id=>book.speakerOf(id)===ref))
      body.append(row(book.name(id),t('story.figures'),[action(t('editors.open'),()=>ctl.visit({view:'figures',ref:id,detail:'role'}))]));
    usage(body,book,ref,ctl);return;
  }
  const id=Object.hasOwn(doc.nodes,ctl.detail)?ctl.detail:doc.entry,line=doc.nodes[id];
  ctl.detail=id;
  const choose=key=>ctl.select('dialogues',ref,key);
  body.append(action(t('conversations.settings'),()=>ctl.command('dialogue',ref)));
  const picker=select(body,'currentLine',t('conversations.line'),lineChoices(book,doc),id);
  picker.onchange=()=>choose(picker.value);
  body.append(node('h3',book.name(line.speaker)),node('p',book.table()[line.text],'speech'));
  const bar=node('div',null,'story-buttons');body.append(bar);
  bar.append(action(t('conversations.editLine'),()=>ctl.command('line',ref,{id})),
    action(t('characters.openRole'),()=>ctl.visit({view:'dialogues',ref:line.speaker})));
  if(!line.choices)bar.append(action(t('conversations.append'),()=>ctl.command('line',ref,{id,append:true})));
  if(line.next)bar.append(action(t('conversations.follow'),()=>choose(line.next)));
  body.append(node('h3',t('conversations.replies')));
  for(const [index,c] of (line.choices??[]).entries()){
    body.append(row(book.table()[c.label],c.next?lineName(book,c.next,doc.nodes[c.next]):t('conversations.end'),[
      action(t('conversations.editReply'),()=>ctl.command('reply',ref,{id,index})),
      ...(c.next?[action(t('conversations.follow'),()=>choose(c.next))]:[])
    ]));
  }
  body.append(action(t('conversations.addReply'),()=>ctl.command('reply',ref,{id})));
  usage(body,book,ref,ctl);
}
