import {t} from '../i18n.js';
import {node} from '../display.js';
import {action,input,select,words,optional,choices} from '../story/form.js';
import {stepFields,conditionField,describeCall} from './calls.js';
import {repeat,usage} from './records.js';
import {registerPuzzle} from '../story/puzzles.js';

export function eventForm(host,book,ref) {
  const event=ref&&book.get(ref);
  const name=input(host,'name',t('common.name'),ref?book.name(ref):'');
  const scopes=[['repeat',t('rules.repeat')],['chapter',t('rules.onceChapter')]];
  if(book.schema.$defs.event.properties.scope)scopes.push(['scene',t('rules.onceScene')]);
  const once=select(host,'frequency',t('rules.frequency'),scopes,event?.once?event.scope??'chapter':'repeat');
  const effects=!!event?.effects || !book.schema.$defs.event.properties.steps;
  const key=effects?'effects':'steps';
  host.append(node('h3',t('rules.steps')));
  const read=stepFields(host,book,event?.[key],{effects});
  return tx=>{
    const id=ref??tx.create('event',name.value,{}),d=tx.update(id);
    d.once=once.value!=='repeat';
    if(once.value==='scene')d.scope='scene';else delete d.scope;
    d[key]=read(tx,id,key);tx.alias(id,name.value);
    return {view:'interactions',ref:id};
  };
}

export function puzzleForm(host,book,ref,_,context) {
  const doc=ref&&book.get(ref);
  const names=words(host,book,'name',t('common.name'),{key:doc?.title});
  const chapter=select(host,'chapter',t('rules.register'),[['',t('rules.noAssignment')],...choices(book,book.game.chapters)],
    context.scopeChapter??(ref?'':context.chapter));
  const condition=conditionField(host,book,doc?.when);
  const incomplete=words(host,book,'incomplete',t('rules.incomplete'),{key:doc?.incomplete});
  host.append(node('h3',t('rules.success')));
  const success=stepFields(host,book,doc?.success);
  const hints=repeat(optional(host,t('rules.hints')),doc?.hints??[],(box,hint)=>{
    const text=words(box,book,'hint',t('rules.hint'),{key:hint?.text});
    const when=conditionField(box,book,hint?.when,true);
    return (tx,id,path,i)=>{
      const cond=when(tx,id,`${path}.${i}.when`);
      return {text:tx.text(id,`hint.${i}`,text(),hint?.text),...(cond&&{when:cond})};
    };
  },t('rules.addHint'),{ordered:true});
  return tx=>{
    const values=names(),id=ref??tx.create('puzzle',values[book.language],{}),d=tx.update(id);
    d.title=tx.text(id,'title',values,d.title);d.incomplete=tx.text(id,'incomplete',incomplete(),d.incomplete);
    d.when=condition(tx,id,'when');d.success=success(tx,id,'success');
    const list=hints(tx,id,'hints');if(list.length)d.hints=list;else delete d.hints;
    if(chapter.value)registerPuzzle(tx,chapter.value,id);
    return {view:'interactions',ref:id};
  };
}

export function drawSequence(body,book,ref,ctl) {
  const doc=book.get(ref),puzzle=doc.kind==='puzzle';
  body.append(action(t(puzzle?'rules.editPuzzle':'rules.editEvent'),()=>ctl.command(doc.kind,ref)));
  if(puzzle)body.append(node('h3',t('rules.condition')),node('p',describeCall(doc.when)),node('p',book.table()[doc.incomplete]));
  body.append(node('h3',t(puzzle?'rules.success':'rules.steps')));
  const list=node('ol');
  for(const s of doc.steps??doc.effects??doc.success){
    const value=s.params.text?book.table()[s.params.text]:Object.values(s.params).find(v=>typeof v==='string');
    const name=typeof value==='string'?(Object.hasOwn(book.manifest.definitions,value)?book.name(value):value):'';
    list.append(node('li',[describeCall(s),name].filter(Boolean).join(' · ')));
  }
  body.append(list);usage(body,book,ref,ctl);
}
