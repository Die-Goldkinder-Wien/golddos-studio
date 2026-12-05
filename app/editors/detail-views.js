import {t} from '../i18n.js';
import {node} from '../display.js';
import {unique} from '../story/change-set.js';
import {action,select,words,mediaChoices,optional,group,toggleGroup} from '../story/form.js';
import {repeat,thumbnail,usage} from './records.js';
import {stepFields,conditionField} from './calls.js';

const pages=doc=>Object.keys(doc.pages).map(id=>[id,id]);

export function viewForm(host,book,ref) {
  const doc=ref&&book.get(ref),names=words(host,book,'name',t('common.name'),{key:doc?.title});
  const entry=doc&&select(host,'entry',t('rules.firstPage'),pages(doc),doc.entry);
  const restore=book.schema.$defs.view.properties.restore&&select(host,'restore',t('rules.reopen'),[
    ['entry',t('rules.firstPage')],['last',t('rules.lastPage')]
  ],doc?.restore);
  const text=!doc&&words(host,book,'pageText',t('rules.pageText'),{multiline:true});
  return tx=>{
    const values=names(),id=ref??tx.create('view',values[book.language],{pages:{},entry:'page-1'}),d=tx.update(id);
    d.title=tx.text(id,'title',values,d.title);
    if(entry)d.entry=entry.value;else d.pages[d.entry]={text:tx.text(id,'page-1',text())};
    if(restore?.value==='last')d.restore='last';else delete d.restore;
    return {view:'interactions',ref:id,detail:d.entry};
  };
}

export function pageForm(host,book,ref,id) {
  const doc=book.get(ref),key=id??unique('page',k=>Object.hasOwn(doc.pages,k)),page=doc.pages[key];
  const text=words(host,book,'pageText',t('rules.pageText'),{key:page?.text,multiline:true});
  const image=select(host,'image',t('scene.baseImage'),[...(page?.model?[]:[['',t('common.none')]]),
    ...mediaChoices(book,book.images())],page?.image??'');
  const targets=pages(doc);if(!page)targets.push([key,key]);
  const controls=repeat(host,page?.controls??[],(box,c)=>{
    const label=words(box,book,'buttonLabel',t('rules.buttonLabel'),{key:c?.label});
    const next=select(box,'next',t('rules.nextPage'),[['',t('rules.closeView')],...targets],c?.next??'');
    const when=conditionField(optional(box,t('rules.onlyWhen')),book,c?.when,true);
    const steps=stepFields(optional(box,t('rules.steps')),book,c?.steps??[]);
    return (tx,owner,path,i)=>{
      const cid=c?.id??unique(`button-${i+1}`,k=>page?.controls?.some(b=>b.id===k));
      const result={...c,id:cid,label:tx.text(owner,`${key}.${cid}`,label(),c?.label)};
      const condition=when(tx,owner,`${path}.${i}.when`),seq=steps(tx,owner,`${path}.${i}.steps`);
      if(condition)result.when=condition;else delete result.when;
      if(seq.length)result.steps=seq;else delete result.steps;
      if(next.value)result.next=next.value;else delete result.next;
      return result;
    };
  },t('rules.addButton'),{ordered:true});
  const allowInput=book.schema.$defs.view.properties.pages.additionalProperties.properties.input;
  const readInput=allowInput&&inputForm(optional(host,t('rules.input')),book,page?.input,targets,key);
  return tx=>{
    const d=tx.update(ref),p=d.pages[key]??={};
    p.text=tx.text(ref,`${key}.text`,text(),p.text);
    if(image.value)p.image=image.value;else delete p.image;
    const list=controls(tx,ref,`${key}.controls`);if(list.length)p.controls=list;else delete p.controls;
    if(readInput){const input=readInput(tx,ref);if(input)p.input=input;else delete p.input;}
    return {view:'interactions',ref,detail:key};
  };
}

function inputForm(host,book,old,targets,key){
  const on=select(host,'hasInput',t('rules.input'),[['',t('common.none')],['yes',t('common.yes')]],old?'yes':'');
  const box=group(host),label=words(box,book,'prompt',t('rules.prompt'),{key:old?.label});
  const submit=words(box,book,'submitLabel',t('rules.submitLabel'),{key:old?.submit});
  const otherwise=select(box,'otherwise',t('rules.otherwise'),targets,old?.otherwise??key);
  const answers=repeat(box,old?.answers??[null],(el,a)=>{
    const value=words(el,book,'answer',t('rules.expected'),{key:a?.value});
    const next=select(el,'answerNext',t('rules.nextPage'),targets,a?.next);
    return (tx,ref,path,i)=>({value:tx.text(ref,`${path}.${i}`,value(),a?.value),next:next.value});
  },t('rules.addAnswer'));
  on.onchange=()=>toggleGroup(box,!!on.value);on.onchange();
  return (tx,ref)=>on.value?{label:tx.text(ref,`${key}.input`,label(),old?.label),submit:tx.text(ref,`${key}.submit`,submit(),old?.submit),
    otherwise:otherwise.value,answers:answers(tx,ref,`${key}.answer`)}:undefined;
}

export function drawView(body,book,ref,ctl){
  const d=book.get(ref),id=Object.hasOwn(d.pages,ctl.detail)?ctl.detail:d.entry,p=d.pages[id];
  ctl.detail=id;
  body.append(action(t('rules.editView'),()=>ctl.command('view',ref)));
  const current=select(body,'currentPage',t('rules.page'),pages(d),id);
  current.onchange=()=>ctl.select('interactions',ref,current.value);
  if(p.image)body.append(thumbnail(book,p.image));
  body.append(node('p',book.table()[p.text]),action(t('rules.editPage'),()=>ctl.command('page',ref,id)),
    action(t('rules.addPage'),()=>ctl.command('page',ref)));
  usage(body,book,ref,ctl);
}
