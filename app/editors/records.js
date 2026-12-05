import {t} from '../i18n.js';
import {node} from '../display.js';
import {publishedRoot} from '../workflow.js';
import {action} from '../story/form.js';

export function chapterTabs(section,tabs,active,choose) {
  const nav=node('nav',null,`record-tabs chapter-tabs ${section}-tabs`);
  nav.setAttribute('aria-labelledby','pageTitle');
  for(const [id,key] of Object.entries(tabs)){
    const b=action(t(key),()=>choose(id),'menu-entry');b.dataset[section+'Tab']=id;
    if(id===active)b.setAttribute('aria-current','page');
    nav.append(b);
  }
  return nav;
}

export function table(label,columns,style) {
  const el=node('table',null,style),head=el.createTHead().insertRow();
  el.setAttribute('aria-label',label);
  for(const key of columns){
    const th=node('th');th.scope='col';
    th.append(node('span',t(key??'chapters.actions'),key?'':'sr-only'));head.append(th);
  }
  el.createTBody();return el;
}

// One expanded row per list/page. Only the disclosure is a toggle: the
// neighbouring record link keeps its own action and accessible name.
export function rowDisclosures(onExpand) {
  let collapse;
  return (tr,{id,label,value,expanded,content})=>{
    const detail=tr.parentElement.insertRow(tr.sectionRowIndex+1),cell=detail.insertCell();
    cell.colSpan=tr.cells.length;detail.id=id;detail.hidden=true;
    const toggle=action(null,()=>{
      const next=detail.hidden;collapse?.();
      if(next)show();
      onExpand(next?value:undefined);
    },'chapter-disclosure');
    toggle.setAttribute('aria-label',label);toggle.setAttribute('aria-controls',id);toggle.setAttribute('aria-expanded','false');
    function show(){
      cell.replaceChildren(content());detail.hidden=false;toggle.setAttribute('aria-expanded','true');
      collapse=()=>{detail.hidden=true;cell.replaceChildren();toggle.setAttribute('aria-expanded','false');collapse=null;};
    }
    if(expanded)show();
    return toggle;
  };
}

export function row(title, detail, actions=[]) {
  const el=node('div',null,'story-row'), copy=node('div'), buttons=node('div',null,'story-buttons');
  copy.append(node('strong',title));
  if(detail)copy.append(node('small',detail));
  buttons.append(...actions); el.append(copy,buttons); return el;
}

export function assetURL(book,id) {
  const variants=book.info.assets.find(a=>a.id===id)?.variants.filter(v=>v.available)??[];
  const v=variants.find(v=>v.language===book.language)??variants.find(v=>!v.language)??variants[0];
  return v ? new URL(v.path,publishedRoot(book.info.savedRevision)).href : null;
}

export function thumbnail(book,id) {
  const src=assetURL(book,id);
  if(!src)return node('p',t('story.noImage'),'subtle');
  const img=node('img',null,'story-image'); img.src=src; img.alt=t('story.assignedImage'); return img;
}

export function visits(book, scenes, ctl, entity) {
  const result=[];
  for(const scene of scenes){
    const parents=book.chaptersOf(scene), objects=entity?book.get(scene).objects.filter(o=>o.entity===entity):[null];
    if(!parents.length)result.push(row(book.name(scene),t('story.noChapter')));
    for(const chapter of parents)for(const obj of objects){
      result.push(row(book.name(scene),[book.name(chapter),obj?.id].filter(Boolean).join(' › '),[
        action(t('story.openScene'),()=>ctl.visit({chapter,scene,object:obj?.id}))
      ]));
    }
  }
  return result.length?result:[node('p',t('story.unused'),'subtle')];
}

export function targetFor(book,ref) {
  const kind=book.get(ref).kind;
  if(kind==='scene')return {chapter:book.chaptersOf(ref)[0],scene:ref};
  if(kind==='profile')return {view:'chapters',ref:book.get(ref).chapter,detail:'profiles',profile:ref};
  const view={chapter:'chapters', location:'places', entity:book.get(ref).category==='character'?'figures':'objects',
    item:'objects',speaker:'dialogues',dialogue:'dialogues',event:'interactions',puzzle:'interactions',view:'interactions',animation:'clips'}[kind];
  return view?{view,ref}:null;
}

export function usage(body,book,ref,ctl) {
  const refs=book.usesOf(ref);
  body.append(node('h3',t('story.usedIn')));
  if(!refs.length)body.append(node('p',t('editors.noUses'),'subtle'));
  for(const id of refs){
    const target=targetFor(book,id);
    body.append(row(book.name(id),'',target?[action(t('editors.open'),()=>ctl.visit(target))]:[]));
  }
}

// Keep form rows in DOM order: reordering moves the inputs themselves, retaining
// translations and unexposed fields rather than reconstructing the form.
export function repeat(parent, entries, draw, addLabel, {ordered=false,remove=true}={}) {
  const list=node('div',null,'editor-rows'), readers=new WeakMap();
  const changed=()=>list.dispatchEvent(new Event('input',{bubbles:true}));
  function add(value) {
    const item=node('fieldset',null,'editor-row');
    list.append(item); readers.set(item,draw(item,value));
    const bar=node('div',null,'story-buttons');
    if(ordered)bar.append(action(t('editors.up'),()=>{if(item.previousElementSibling){list.insertBefore(item,item.previousElementSibling);changed();}}),
      action(t('editors.down'),()=>{if(item.nextElementSibling){list.insertBefore(item.nextElementSibling,item);changed();}}));
    if(remove)bar.append(action(t('editors.remove'),()=>{item.remove();changed();}));
    item.append(bar);
  }
  parent.append(list,action(addLabel,()=>{add(null);changed();}));
  entries.forEach(add);
  return (...args)=>[...list.children].map((item,i)=>readers.get(item)(...args,i));
}
