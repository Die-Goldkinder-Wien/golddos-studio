import {t, problem} from '../i18n.js';
import {node} from '../display.js';
import {createChapter, editChapter, editScene, addScene, detachScene} from './chapters.js';
import {select, input, group, words, choices, toggleGroup, sceneUses, optional} from './form.js';
import {slug} from './change-set.js';
import {sceneSpace} from '../editors/stage.js';

function chooseScene(parent, book, chapter, preferredPlace) {
  const scenes = book.refs('scene').filter(ref => !chapter?.scenes.includes(ref));
  const mode = select(parent, 'source', t('chapters.source'), [
    ['new', t('chapters.newScene')],
    ...(scenes.length ? [['existing', t('chapters.shareScene')]] : [])
  ]);
  const fresh = group(parent);
  const titles = words(fresh, book, 'sceneName', t('chapters.newName'));
  const place = select(fresh, 'place', t('chapters.location'), choices(book, book.refs('location')), preferredPlace);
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
  return () => mode.value === 'existing' ? {existing: existing.value} : {titles: titles(), location: place.value};
}

export function chapterForm(parent, book, ref, preferredPlace) {
  const chapter = ref && book.get(ref);
  const localised = !!book.schema.$defs.chapter.properties.title;
  const names = localised ? words(parent, book, 'chapterName', t('chapters.name'), {key: chapter?.title, initial: ref ? book.name(ref) : ''})
    : input(parent, 'chapterName', t('chapters.studioName'), ref ? book.name(ref) : '');
  const titles = () => localised ? names() : {[book.language]: names.value.trim()};
  if (!ref) {
    const choice = chooseScene(group(parent, t('chapters.firstScene')), book, null, preferredPlace);
    return tx => createChapter(tx, {titles: titles(), choice: choice()});
  }
  const start = select(parent, 'start', t('story.entryScene'), choices(book, chapter.scenes), chapter.entryScene);
  const next = book.schema.$defs.chapter.properties.completion && select(parent, 'nextChapter', t('chapters.nextChapter'),
    [['', t('chapters.noNext')], ...choices(book, book.game.chapters)], chapter.completion?.nextChapter ?? '');
  const check = node('input');
  check.type = 'checkbox';
  check.name = 'firstChapter';
  check.checked = book.game.entryChapter === ref;
  check.disabled = check.checked;
  const label = node('label', null, 'check');
  label.append(check, t('chapters.firstChapter'));
  parent.append(label);
  const setup = optional(parent, t('chapters.setup'));
  const access = select(setup, 'accessible', t('chapters.accessible'), [['yes', t('common.yes')], ['no', t('chapters.devOnly')]], chapter.playerAccessible === false ? 'no' : 'yes');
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
    return editChapter(tx, ref, {titles: titles(), entryScene: start.value, first: check.checked,
      flags: result, accessible: access.value === 'yes', nextChapter: next?.value});
  };
}

export function addSceneForm(parent, book, ref, preferredPlace) {
  parent.append(node('p', t('chapters.forChapter',{name:book.name(ref)}), 'subtle'));
  const choice = chooseScene(parent, book, book.get(ref), preferredPlace);
  return tx => addScene(tx, ref, choice());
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
