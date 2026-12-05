import {t,problem} from '../i18n.js';
import {node} from '../display.js';
import {action,choices,select} from '../story/form.js';
import {assignablePuzzles,puzzleTriggers,registerPuzzle} from '../story/puzzles.js';
import {table} from './records.js';

export function assignPuzzleForm(host,book,ref) {
  const available=assignablePuzzles(book,ref);
  if(!available.length)throw problem('chapters.noAssignablePuzzles');
  const pick=select(host,'puzzle',t('rules.param-puzzle'),choices(book,available));
  host.append(node('p',t('chapters.assignPuzzleHint'),'subtle'));
  return tx=>{
    if(!available.includes(pick.value))throw problem('story.rescan');
    registerPuzzle(tx,ref,pick.value);return {view:'chapters',ref,detail:'puzzles'};
  };
}

export function drawChapterPuzzles(host,book,ref,ctl) {
  const bar=node('div',null,'chapter-table-actions');
  const assign=action(t('chapters.assignPuzzle'),()=>ctl.command('assignPuzzle',ref),'primary');
  assign.disabled=!assignablePuzzles(book,ref).length;
  if(assign.disabled)assign.title=t('chapters.noAssignablePuzzles');
  bar.append(assign);
  const list=table(t('rules.puzzles'),['rules.param-puzzle','chapters.triggeredBy'],'chapter-table puzzle-table');
  host.replaceChildren(bar,list);
  for(const [id,triggers] of puzzleTriggers(book,ref)){
    const tr=list.tBodies[0].insertRow();tr.dataset.puzzle=id;
    tr.insertCell().append(action(book.name(id),()=>ctl.visit({view:'interactions',ref:id,chapter:ref}),'chapter-link'));
    const cell=tr.insertCell();
    if(!triggers.length){cell.append(node('span',t('chapters.noPuzzleTrigger'),'subtle'));continue;}
    const paths=node('ul',null,'puzzle-triggers');
    for(const {labels,route} of triggers){
      const li=node('li'),label=labels.join(' → ');
      if(route)li.append(action(label,()=>ctl.visit(route),'chapter-link'));
      else li.textContent=label;
      paths.append(li);
    }
    cell.append(paths);
  }
  if(!list.tBodies[0].rows.length)host.append(node('p',t('chapters.noPuzzles'),'subtle'));
}
