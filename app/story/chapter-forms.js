import {t, problem} from '../i18n.js';
import {node} from '../display.js';
import {createChapter,createScene,editScene,assignScene,detachScene} from './chapters.js';
import {select, input, group, words, choices, toggleGroup, sceneUses, optional} from './form.js';
import {slug} from './change-set.js';
import {sceneSpace} from '../editors/stage.js';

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

export function createSceneForm(parent,book,ref,_,context) {
  const chapter=select(parent,'chapter',t('story.chapter'),choices(book,book.game.chapters),context.chapter);
  const read=freshScene(parent,book,context.location);
  return tx=>createScene(tx,chapter.value,read());
}

export function flagsForm(setup,book,ref) {
  const chapter=book.get(ref);
  setup.append(node('p', t('chapters.flagsHint'), 'subtle'));
  const values = [['false', t('chapters.off')], ['true', t('chapters.on')]];
  const flags = Object.entries(chapter.flags).map(([k, v]) => [k, select(setup, 'flag.' + k, k, values, String(v))]);
  const newFlag = input(setup, 'newFlag', t('chapters.newFlag'), '', {required: false});
  const initial = select(setup, 'initialFlag', t('chapters.initialFlag'), values);
  return tx => {
    const result = Object.fromEntries(flags.map(([k, f]) => [k, f.value === 'true']));
    if (newFlag.value.trim()) {
      const key = slug(newFlag.value);
      if (Object.hasOwn(result, key)) throw problem('chapters.duplicateFlag');
      result[key] = initial.value === 'true';
    }
    tx.update(ref).flags=result;
    return {view:'chapters',ref,detail:'values'};
  };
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
  let entries;
  const supported = book.schema.$defs.scene.properties.onEnter?.propertyNames?.enum;
  if (supported) {
    const setup = optional(parent, t('chapters.entryEvents'));
    const events = [['', t('chapters.noEvent')], ...choices(book, book.refs('event'))];
    entries = supported.map(k => [k, select(setup, 'onEnter.' + k, t(`chapters.${k}`,{},k), events, scene.onEnter?.[k])]);
  }
  const applySpace=sceneSpace(parent,book,scene);
  return tx => {
    const target=editScene(tx, ref, {titles: titles(), location: location.value,
      onEnter: entries && Object.fromEntries(entries.filter(([, el]) => el.value).map(([k, el]) => [k, el.value]))});
    applySpace(tx.update(ref));return target;
  };
}

export function detachForm(parent, book, chapter, scene) {
  parent.append(node('p', t('chapters.detachPrompt',{scene:book.name(scene),chapter:book.name(chapter)})));
  parent.append(node('small', t('chapters.detachHint')));
  return tx => detachScene(tx, chapter, scene);
}
