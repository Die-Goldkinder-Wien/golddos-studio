import {t} from '../i18n.js';
import {node} from '../display.js';
import {action} from '../story/form.js';
import {outgoing} from '../story/transitions.js';

function table(label,columns,style) {
  const el=node('table',null,style),head=el.createTHead().insertRow();
  el.setAttribute('aria-label',label);
  for(const key of columns){
    const th=node('th');th.scope='col';
    th.append(node('span',t(key??'chapters.actions'),key?'':'sr-only'));head.append(th);
  }
  el.createTBody();return el;
}

function transitions(book,chapter,scene,ctl) {
  const box=node('section',null,'transition-panel');
  box.append(node('h3',t('chapters.transitions')));
  const exits=outgoing(book,chapter,scene);
  if(!exits.length){box.append(node('p',t('chapters.noTransitions'),'subtle'));return box;}
  const list=table(t('chapters.transitions'),['chapters.trigger','chapters.destination',null],'transition-table');
  for(const source of exits){
    const tr=list.tBodies[0].insertRow();tr.insertCell().textContent=source.label;
    tr.insertCell().textContent=book.name(source.destination);
    tr.insertCell().append(action(t('chapters.toTrigger'),()=>ctl.visit(source.route,
      ()=>ctl.openCommand('transitionTarget',source.owner,source)),'chapter-link'));
  }
  box.append(list);return box;
}

export function drawChapterScenes(host,book,chapter,ctl,expanded,onExpand) {
  const ch=book.get(chapter),start=book.get(ch.entryProfile).scene;
  const toolbar=node('div',null,'chapter-table-actions');
  const assign=action(t('chapters.assignScene'),()=>ctl.command('assignScene',chapter),'primary');
  assign.disabled=!book.refs('scene').some(s=>!ch.scenes.includes(s));
  if(assign.disabled)assign.title=t('chapters.noAssignable');
  toolbar.append(assign);
  const list=table(t('story.chapterScenes'),['chapters.sceneTitle','chapters.location',null],'chapter-scenes-table');
  host.replaceChildren(toolbar,list);
  let collapse;
  for(const [i,scene] of ch.scenes.entries()){
    const name=book.name(scene),tr=list.tBodies[0].insertRow();tr.dataset.scene=scene;
    const cell=node('div',null,'chapter-scene-title'),copy=node('div');
    const title=action(name,()=>ctl.visit({chapter,scene}),'chapter-link');
    copy.append(title);
    if(scene===start)copy.append(node('small',t('story.entryScene'),'start-scene'));
    const others=book.chaptersOf(scene).filter(r=>r!==chapter).map(r=>book.name(r));
    if(others.length)copy.append(node('small',t('chapters.alsoIn',{chapters:others.join(', ')})));
    tr.insertCell().append(cell);
    tr.insertCell().textContent=book.name(book.get(scene).location);
    const detach=action(t('story.detach'),()=>ctl.command('detach',chapter,scene));
    detach.disabled=scene===start;tr.insertCell().append(detach);

    const detail=list.tBodies[0].insertRow(),body=detail.insertCell();body.colSpan=3;
    detail.hidden=true;detail.id=`chapter-scene-exits-${i}`;
    const toggle=action(null,()=>{
      const next=detail.hidden;
      collapse?.();
      if(next)show();
      onExpand(next?scene:null);
    },'scene-disclosure');
    toggle.setAttribute('aria-label',t('chapters.toggleTransitions',{name}));
    toggle.setAttribute('aria-controls',detail.id);toggle.setAttribute('aria-expanded','false');
    cell.append(toggle,copy);
    function show(){
      body.replaceChildren(transitions(book,chapter,scene,ctl));detail.hidden=false;
      toggle.setAttribute('aria-expanded','true');
      collapse=()=>{detail.hidden=true;body.replaceChildren();toggle.setAttribute('aria-expanded','false');collapse=null;};
    }
    if(scene===expanded)show();
  }
}
