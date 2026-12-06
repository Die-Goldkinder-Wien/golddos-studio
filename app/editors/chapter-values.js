import {t} from '../i18n.js';
import {node} from '../display.js';
import {action} from '../story/form.js';
import {chapterValueUses,sceneFlagUses} from '../story/value-uses.js';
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
    case 'core:flag':case 'core:set-flag':case 'core:local':case 'core:set-local':detail=flagName(p.value);break;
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

function drawValues(host,book,ref,ctl,kind,uses,expanded,disclosure) {
  const locals=kind==='locals',flag=kind!=='variables',title=t(locals?'chapters.flags':`chapters.${kind}`);
  const section=node('section'),bar=node('div',null,'value-heading');
  host.append(section);section.append(bar);bar.append(node('h2',title));
  if(!book.schema.$defs[locals?'scene':'chapter'].properties[kind]){
    section.append(node('p',t('editors.unsupported'),'subtle'));return;
  }
  const add=flag?'createFlag':'createVariable';
  bar.append(action(t('chapters.'+add),()=>ctl.command(add,ref),'primary'));
  const columns=['chapters.identifier',...(flag?[]:['chapters.valueType']),'chapters.initial',...(locals?['scene.onReturn']:[]),'chapters.usage'];
  const list=table(title,columns,'chapter-table value-table');list.dataset.values=kind;section.append(list);
  renderRows(list,Object.entries(book.get(ref)[kind]??{}),(tr,[key,def])=>{
    const found=uses.get(key),count=found.writes.length+found.reads.length+found.profiles.length;
    tr.dataset.value=key;
    tr.insertCell().append(action(key,()=>ctl.command(flag?'flags':'variable',ref,key),'chapter-link'));
    if(!flag)tr.insertCell().textContent=typeName(valueType(def.initial));
    tr.insertCell().textContent=flag?flagName(locals?def.initial:def):display(def.initial);
    if(locals)tr.insertCell().textContent=t(`scene.${def.restore}`);
    const cell=tr.insertCell(),summary=node('div',null,'value-summary');
    const toggle=disclosure(tr,{id:`uses-${kind}-${key}`,label:t('chapters.toggleUses',{name:key}),value:{kind,value:key},
      expanded:expanded?.kind===kind&&expanded.value===key,content:()=>usePanel(book,ref,ctl,found)});
    summary.append(toggle,node('span',t('chapters.'+(count===0?'unused':count===1?'oneUse':'useCount'),{count})));
    cell.append(summary);
  });
  if(!uses.size)section.append(node('p',t(locals?'scene.noFlags':flag?'chapters.noFlags':'chapters.noVariables'),'subtle'));
}

export function drawChapterValues(host,book,ref,ctl,expanded,onExpand) {
  const uses=chapterValueUses(book,ref),disclosure=rowDisclosures(onExpand);
  host.replaceChildren(node('p',t('chapters.initialHint'),'subtle'));
  for(const kind of ['flags','variables'])drawValues(host,book,ref,ctl,kind,uses[kind],expanded,disclosure);
}

export function drawSceneFlags(host,book,ref,chapter,ctl,expanded,onExpand) {
  host.replaceChildren();
  drawValues(host,book,ref,ctl,'locals',sceneFlagUses(book,ref,chapter),{kind:'locals',value:expanded},rowDisclosures(onExpand));
}
