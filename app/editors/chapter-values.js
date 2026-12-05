import {t} from '../i18n.js';
import {node} from '../display.js';
import {action} from '../story/form.js';
import {chapterValueUses} from '../story/value-uses.js';
import {describeCall} from './calls.js';
import {sourceLink} from './progression-action.js';
import {rowDisclosures} from './records.js';
import {table,renderRows} from '../data-table.js';
import {flagName,typeName,valueType} from './value-forms.js';

const display=v=>typeof v==='boolean'?t(v?'common.yes':'common.no'):JSON.stringify(v);

function usageLabel({call,labels,placeholders}) {
  const p=call.params;
  let detail='';
  switch(call.type){
    case 'core:flag':case 'core:set-flag':detail=flagName(p.value);break;
    case 'core:value':detail=`${t(`rules.option-${p.op??'eq'}`)} ${display(p.value)}`;break;
    case 'core:write':detail=display(p.value);break;
    case 'core:add':detail=p.amount>0?`+${p.amount}`:String(p.amount);break;
    case 'core:feedback':detail=placeholders.map(name=>`{${name}}`).join(', ');break;
  }
  return [...labels,[describeCall(call),detail].filter(Boolean).join(': ')].join(' → ');
}

function usePanel(book,ref,ctl,uses) {
  const panel=node('div',null,'transition-panel value-uses');
  for(const [group,heading,empty] of [['writes','writtenBy','noWrites'],['reads','readBy','noReads']]){
    panel.append(node('h3',t('chapters.'+heading)));
    if(!uses[group].length){panel.append(node('p',t('chapters.'+empty),'subtle'));continue;}
    const list=node('ul',null,'puzzle-triggers');
    for(const source of uses[group]){
      const li=node('li');li.append(sourceLink(ctl,source,usageLabel(source)));list.append(li);
    }
    panel.append(list);
  }
  if(uses.profiles.length){
    const list=node('ul',null,'puzzle-triggers');
    for(const {profile,value} of uses.profiles){
      const li=node('li'),route={view:'chapters',ref,detail:'profiles',profile,tab:'flags'};
      li.append(action(`${book.name(profile)} → ${flagName(value)}`,()=>ctl.visit(route),'chapter-link'));list.append(li);
    }
    panel.append(node('h3',t('chapters.overriddenIn')),list);
  }
  return panel;
}

export function drawChapterValues(host,book,ref,ctl,expanded,onExpand) {
  const ch=book.get(ref),uses=chapterValueUses(book,ref),disclosure=rowDisclosures(onExpand);
  host.replaceChildren(node('p',t('chapters.initialHint'),'subtle'));
  for(const kind of ['flags','variables']){
    const flag=kind==='flags',section=node('section'),title=t('chapters.'+kind),bar=node('div',null,'value-heading');
    host.append(section);section.append(bar);bar.append(node('h2',title));
    if(!book.schema.$defs.chapter.properties[kind]){
      section.append(node('p',t('editors.unsupported'),'subtle'));continue;
    }
    const add=flag?'createFlag':'createVariable';
    bar.append(action(t('chapters.'+add),()=>ctl.command(add,ref),'primary'));
    const columns=['chapters.identifier',...(flag?[]:['chapters.valueType']),'chapters.initial','chapters.usage'];
    const list=table(title,columns,'chapter-table value-table');list.dataset.values=kind;section.append(list);
    renderRows(list,Object.entries(ch[kind]??{}),(tr,[key,def])=>{
      const found=uses[kind].get(key),count=found.writes.length+found.reads.length+found.profiles.length;
      tr.dataset.value=key;
      tr.insertCell().append(action(key,()=>ctl.command(flag?'flags':'variable',ref,key),'chapter-link'));
      if(!flag)tr.insertCell().textContent=typeName(valueType(def.initial));
      tr.insertCell().textContent=flag?flagName(def):display(def.initial);
      const cell=tr.insertCell(),summary=node('div',null,'value-summary');
      const toggle=disclosure(tr,{id:`uses-${kind}-${key}`,label:t('chapters.toggleUses',{name:key}),value:{kind,value:key},
        expanded:expanded?.kind===kind&&expanded.value===key,content:()=>usePanel(book,ref,ctl,found)});
      summary.append(toggle,node('span',t('chapters.'+(count===0?'unused':count===1?'oneUse':'useCount'),{count})));
      cell.append(summary);
    });
    if(!uses[kind].size)section.append(node('p',t(flag?'chapters.noFlags':'chapters.noVariables'),'subtle'));
  }
}
