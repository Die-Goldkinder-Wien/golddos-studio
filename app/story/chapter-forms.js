import {t, problem} from '../i18n.js';
import {node} from '../display.js';
import {createChapter,createScene,editScene,assignScene,detachScene} from './chapters.js';
import {select, input, group, words, choices, toggleGroup, sceneUses, optional} from './form.js';
import {sceneSpace} from '../editors/stage.js';
import {repeat} from '../editors/records.js';

function freshScene(parent,book,preferredPlace){
  const titles=words(parent,book,'sceneName',t('chapters.newName'));
  const place=select(parent,'place',t('chapters.location'),choices(book,book.refs('location')),preferredPlace);
  return ()=>({titles:titles(),location:place.value});
}

function chooseFirstScene(parent, book, preferredPlace) {
  const scenes = book.refs('scene');
  const mode = select(parent, 'source', t('chapters.source'), [
    ['new', t('chapters.newScene')],
    ...(scenes.length ? [['existing', t('chapters.shareScene')]] : [])
  ]);
  const fresh = group(parent);
  const read=freshScene(fresh,book,preferredPlace);
  const shared = group(parent);
  const existing = select(shared, 'existing', t('chapters.existingScene'), choices(book, scenes));
  const hint = node('p', '', 'subtle');
  shared.append(hint);
  const update = () => {
    toggleGroup(fresh, mode.value === 'new');
    toggleGroup(shared, mode.value === 'existing');
    const others = book.chaptersOf(existing.value).map(ref => book.name(ref));
    hint.textContent = [others.length ? t('chapters.usedBy',{chapters:others.join(', ')}) : '', t('chapters.sharingHint')].filter(Boolean).join(' ');
  };
  mode.onchange = existing.onchange = update;
  update();
  return () => mode.value === 'existing' ? {existing: existing.value} : read();
}

export function chapterForm(parent, book, preferredPlace) {
  const localised = !!book.schema.$defs.chapter.properties.title;
  const names = localised ? words(parent, book, 'chapterName', t('chapters.name'))
    : input(parent, 'chapterName', t('chapters.studioName'));
  const titles = () => localised ? names() : {[book.language]: names.value.trim()};
  const choice = chooseFirstScene(group(parent, t('chapters.firstScene')), book, preferredPlace);
  return tx => createChapter(tx, {titles: titles(), choice: choice()});
}

export function createSceneForm(parent,book) {
  const read=freshScene(parent,book);
  return tx=>({view:'scenes',scene:createScene(tx,read())});
}

export function assignSceneForm(parent,book,ref) {
  const scenes=book.refs('scene').filter(s=>!book.get(ref).scenes.includes(s));
  if(!scenes.length)throw problem('chapters.noAssignable');
  parent.append(node('p', t('chapters.forChapter',{name:book.name(ref)}), 'subtle'));
  const pick=select(parent,'existing',t('chapters.existingScene'),choices(book,scenes));
  return tx=>assignScene(tx,ref,pick.value);
}

export function sceneForm(parent, book, ref) {
  sceneUses(parent, book, ref);
  const scene = book.get(ref);
  const titles = words(parent, book, 'sceneName', t('chapters.sceneName'), {key: scene.title});
  const location = select(parent, 'place', t('chapters.location'), choices(book, book.refs('location')), scene.location);
  const locals=book.schema.$defs.scene.properties.locals&&repeat(optional(parent,t('scene.locals')),Object.entries(scene.locals??{}),(el,row)=>{
    const [key,v]=row??[],id=input(el,'localKey',t('chapters.identifier'),key);id.readOnly=!!key;
    const initial=select(el,'localInitial',t('chapters.initial'),[['false',t('chapters.off')],['true',t('chapters.on')]],String(v?.initial??false));
    const restore=select(el,'localRestore',t('scene.onReturn'),[['retain',t('scene.retain')],['reset',t('scene.reset')]],v?.restore);
    return ()=>[id.value,{initial:initial.value==='true',restore:restore.value}];
  },t('chapters.createFlag'));
  return tx=>{
    editScene(tx,ref,{titles:titles(),location:location.value});
    if(locals){
      const rows=locals(),values=Object.fromEntries(rows);
      if(Object.keys(values).length!==rows.length)throw problem('chapters.duplicateFlag');
      if(rows.length)tx.update(ref).locals=values;else delete tx.update(ref).locals;
    }
    return {scene:ref,tab:'settings'};
  };
}

export function scenePathsForm(host,book,ref){
  const apply=sceneSpace(host,book,book.get(ref));
  return tx=>{apply(tx.update(ref));return {scene:ref,tab:'paths'};};
}

export function sceneHooksForm(parent,book,ref){
  const scene=book.get(ref);
  let entries;
  const supported = book.schema.$defs.scene.properties.onEnter?.propertyNames?.enum;
  if (supported) {
    const setup = optional(parent, t('chapters.entryEvents'));
    const events = [['', t('chapters.noEvent')], ...choices(book, book.refs('event'))];
    entries = supported.map(k => [k, select(setup, 'onEnter.' + k, t(`chapters.${k}`,{},k), events, scene.onEnter?.[k])]);
  }
  const events=[['',t('chapters.noEvent')],...choices(book,book.refs('event'))];
  const goals=new Set([...Object.keys(scene.onObjective??{}),...book.chaptersOf(ref).flatMap(ch=>Object.keys(book.get(ch).objectives??{}))]);
  const objectives=book.schema.$defs.scene.properties.onObjective&&[...goals].map(id=>[id,select(parent,'onObjective.'+id,
    t('chapters.goalReached',{name:id}),events,scene.onObjective?.[id])]);
  return tx => {
    const d=tx.update(ref);
    for(const [key,fields] of [['onEnter',entries],['onObjective',objectives]])if(fields){
      const values=Object.fromEntries(fields.filter(([,el])=>el.value).map(([k,el])=>[k,el.value]));
      if(Object.keys(values).length)d[key]=values;else delete d[key];
    }
    return {scene:ref,tab:'actions'};
  };
}

export function detachForm(parent, book, chapter, scene) {
  parent.append(node('p', t('chapters.detachPrompt',{scene:book.name(scene),chapter:book.name(chapter)})));
  parent.append(node('small', t('chapters.detachHint')));
  return tx => detachScene(tx, chapter, scene);
}
