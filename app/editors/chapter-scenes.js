import {t} from '../i18n.js';
import {node} from '../display.js';
import {action} from '../story/form.js';
import {outgoing} from '../story/transitions.js';
import {rowDisclosures} from './records.js';
import {table,renderRows} from '../data-table.js';

function transitions(book,chapter,scene,ctl) {
  const box=node('section',null,'transition-panel');
  box.append(node('h3',t('chapters.transitions')));
  const exits=outgoing(book,chapter,scene);
  if(!exits.length){box.append(node('p',t('chapters.noTransitions'),'subtle'));return box;}
  const list=table(t('chapters.transitions'),['chapters.trigger','chapters.destination',null],'transition-table');
  renderRows(list,exits,(tr,source)=>{
    tr.insertCell().textContent=source.label;
    tr.insertCell().textContent=book.name(source.destination);
    tr.insertCell().append(action(t('chapters.toTrigger'),()=>ctl.visit(source.route,
      ()=>ctl.openCommand('transitionTarget',source.owner,source)),'chapter-link'));
  });
  box.append(list);return box;
}

export function drawChapterScenes(host,book,chapter,ctl,expanded,onExpand) {
  const ch=book.get(chapter),start=book.get(ch.entryProfile).scene;
  const toolbar=node('div',null,'chapter-table-actions');
  const assign=action(t('chapters.assignScene'),()=>ctl.command('assignScene',chapter),'primary');
  assign.disabled=!book.refs('scene').some(s=>!ch.scenes.includes(s));
  if(assign.disabled)assign.title=t('chapters.noAssignable');
  toolbar.append(assign);
  const list=table(t('story.chapterScenes'),[{label:'chapters.sceneTitle',value:s=>book.name(s)},'chapters.location',null],'chapter-scenes-table');
  host.replaceChildren(toolbar,list);
  const disclosure=rowDisclosures(onExpand);
  renderRows(list,ch.scenes,(tr,scene,i)=>{
    const name=book.name(scene);tr.dataset.scene=scene;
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

    const toggle=disclosure(tr,{id:`chapter-scene-exits-${i}`,label:t('chapters.toggleTransitions',{name}),value:scene,
      expanded:scene===expanded,content:()=>transitions(book,chapter,scene,ctl)});
    toggle.classList.add('scene-disclosure');
    cell.append(toggle,copy);
  });
}
