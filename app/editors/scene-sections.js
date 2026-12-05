import {t} from '../i18n.js';
import {node} from '../display.js';
import {action} from '../story/form.js';
import {table,renderRows} from '../data-table.js';
import {sceneCallRoots} from '../story/action-sources.js';
import {describeCall} from './calls.js';
import {mediaRows} from './records.js';

export const sceneTabs={canvas:'scene.artwork',objects:'scene.objects',paths:'scene.paths',actions:'scene.actions',settings:'chapters.settings',media:'chapters.mediaList'};

function sceneMedia(book,scene){
  if(book.chaptersOf(scene).length)return book.info.assets.filter(a=>a.uses.some(u=>u.scenes.includes(scene)));
  // Scenes without a chapter are not included in the engine's chapter inventory.
  const refs=new Set();
  function collect(value){
    if(value&&typeof value==='object')Object.values(value).forEach(collect);
    else if(typeof value==='string'&&!refs.has(value)){
      if(value.startsWith('asset:'))refs.add(value);
      else if(/^(location|entity|animation|event|dialogue|speaker|view):/.test(value)&&Object.hasOwn(book.manifest.definitions,value)){
        refs.add(value);collect(book.get(value));
      }
    }
  }
  collect(book.get(scene));
  return book.info.assets.filter(a=>refs.has(a.id));
}

function actions(host,book,ctl,scene,chapter){
  const rows=[];
  for(const root of sceneCallRoots(book,chapter,scene)){
    if(root.call&&(!root.click||root.role!=='action'))continue;
    const call=root.call,p=call?.params??{},target=root.target??p.dialogue??p.event??p.view??p.puzzle;
    const trigger=root.object?t('scene.clickTrigger',{name:root.labels.join(' › ')}):root.labels.join(' › ');
    const route={view:'scenes',chapter,scene,object:root.object};
    const openTarget=target&&(()=>ctl.visit({view:target.startsWith('dialogue:')?'dialogues':'interactions',ref:target,chapter}));
    const effect=p.scene?[book.name(p.scene),p.entry].filter(Boolean).join(', '):
      target?book.name(target):p.text?book.table()[p.text]??p.text:describeCall(call);
    rows.push({trigger,effect,open:root.object?()=>ctl.visit(route,()=>ctl.openCommand('interaction')):openTarget,openTarget});
  }
  const list=table(t('scene.actions'),['chapters.trigger','chapters.action'],'scene-table');
  renderRows(list,rows,(tr,r)=>{
    tr.insertCell().append(action(r.trigger,r.open,'chapter-link'));
    tr.insertCell().append(r.openTarget?action(r.effect,r.openTarget,'chapter-link'):r.effect);
  });
  host.append(list);
  if(!rows.length)host.append(node('p',t('scene.noActions'),'subtle'));
  if(book.schema.$defs.scene.properties.onEnter)host.append(action(t('scene.events'),()=>ctl.command('sceneHooks',scene)));
}

export function drawSceneSection(host,book,ctl,scene,chapter,tab){
  const d=book.get(scene),props=book.schema.$defs.scene.properties;
  host.replaceChildren(node('h2',t(sceneTabs[tab])));
  if(tab==='media')mediaRows(host,sceneMedia(book,scene),target=>ctl.visit(target),'scene.noMedia');
  if(tab==='actions')actions(host,book,ctl,scene,chapter);
  if(tab==='paths'){
    if(props.walker||props.entries){
      host.append(node('p',d.walker?t('scene.walkerSummary',{start:d.walker.start.join(', '),bounds:d.walker.bounds.join(', ')}):t('scene.noWalker')));
      host.append(node('p',t('scene.entrySummary',{entries:Object.keys(d.entries??{}).join(', ')||t('common.none')})),
        action(t('scene.editPaths'),()=>ctl.command('scenePaths',scene)));
    }else host.append(node('p',t('editors.unsupported')));
  }
  if(tab==='settings'){
    const owners=book.chaptersOf(scene).map(ch=>book.name(ch));
    host.append(node('p',t('scene.location',{name:book.name(d.location)})),
      node('p',owners.length?t('chapters.usedBy',{chapters:owners.join(', ')}):t('scene.unassigned')));
    const edit=action(t('scene.edit'),()=>ctl.command('scene',scene));edit.id='editThisScene';host.append(edit);
  }
}
