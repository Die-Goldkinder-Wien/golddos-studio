import {node} from '../display.js';
import {createChapter, editChapter, editScene, addScene, detachScene} from './chapters.js';
import {select, input, group, words, choices, toggleGroup, sceneUses, optional} from './form.js';
import {slug} from './change-set.js';

function chooseScene(parent, book, chapter, preferredPlace) {
  const scenes = book.refs('scene').filter(ref => !chapter?.scenes.includes(ref));
  const mode = select(parent, 'source', 'Wie soll die Szene entstehen?', [
    ['new', 'Neue Szene an einem Schauplatz anlegen'],
    ...(scenes.length ? [['existing', 'Vorhandene Szene mitverwenden']] : [])
  ]);
  const fresh = group(parent);
  const titles = words(fresh, book, 'sceneName', 'Name der neuen Szene');
  const place = select(fresh, 'place', 'Schauplatz', choices(book, book.refs('location')), preferredPlace);
  const shared = group(parent);
  const existing = select(shared, 'existing', 'Vorhandene Szene', choices(book, scenes));
  const hint = node('p', '', 'subtle');
  shared.append(hint);
  const update = () => {
    toggleGroup(fresh, mode.value === 'new');
    toggleGroup(shared, mode.value === 'existing');
    const others = book.chaptersOf(existing.value).map(ref => book.name(ref));
    hint.textContent = `${others.length ? `Bereits in: ${others.join(', ')}. ` : ''}Figuren, Dialoge und Ausgänge bleiben gemeinsam. Für einen anderen Besuch wähle „Neue Szene“.`;
  };
  mode.onchange = existing.onchange = update;
  update();
  return () => mode.value === 'existing' ? {existing: existing.value} : {titles: titles(), location: place.value};
}

export function chapterForm(parent, book, ref, preferredPlace) {
  const chapter = ref && book.get(ref);
  const localised = !!book.schema.$defs.chapter.properties.title;
  const names = localised ? words(parent, book, 'chapterName', 'Kapitelname', {key: chapter?.title, initial: ref ? book.name(ref) : ''})
    : input(parent, 'chapterName', 'Kapitelname in Studio', ref ? book.name(ref) : '');
  const titles = () => localised ? names() : {[book.language]: names.value.trim()};
  if (!ref) {
    const choice = chooseScene(group(parent, 'Erste Szene'), book, null, preferredPlace);
    return tx => createChapter(tx, {titles: titles(), choice: choice()});
  }
  const start = select(parent, 'start', 'Startszene', choices(book, chapter.scenes), chapter.entryScene);
  const next = book.schema.$defs.chapter.properties.completion && select(parent, 'nextChapter', 'Folgekapitel nach Abschluss',
    [['', 'Kein festes Folgekapitel'], ...choices(book, book.game.chapters)], chapter.completion?.nextChapter ?? '');
  const check = node('input');
  check.type = 'checkbox';
  check.name = 'firstChapter';
  check.checked = book.game.entryChapter === ref;
  check.disabled = check.checked;
  const label = node('label', null, 'check');
  label.append(check, 'Spiel mit diesem Kapitel beginnen');
  parent.append(label);
  const setup = optional(parent, 'Zugang und Startwerte');
  const access = select(setup, 'accessible', 'Im Spiel zugänglich', [['yes', 'Ja'], ['no', 'Nur in der Entwicklung']], chapter.playerAccessible === false ? 'no' : 'yes');
  setup.append(node('p', 'Kapitel-Schalter steuern Bedingungen. Ein Einstiegsprofil kann ihre Startwerte überschreiben.', 'subtle'));
  const values = [['false', 'Aus'], ['true', 'Ein']];
  const flags = Object.entries(chapter.flags).map(([k, v]) => [k, select(setup, 'flag.' + k, k, values, String(v))]);
  const newFlag = input(setup, 'newFlag', 'Weiterer Schalter (optional)', '', {required: false});
  const initial = select(setup, 'initialFlag', 'Startwert für neuen Schalter', values);
  return tx => {
    const result = Object.fromEntries(flags.map(([k, f]) => [k, f.value === 'true']));
    if (newFlag.value.trim()) {
      const key = slug(newFlag.value);
      if (Object.hasOwn(result, key)) throw Error('Diesen Schalter gibt es im Kapitel bereits.');
      result[key] = initial.value === 'true';
    }
    return editChapter(tx, ref, {titles: titles(), entryScene: start.value, first: check.checked,
      flags: result, accessible: access.value === 'yes', nextChapter: next?.value});
  };
}

export function addSceneForm(parent, book, ref, preferredPlace) {
  parent.append(node('p', `Für Kapitel „${book.name(ref)}“`, 'subtle'));
  const choice = chooseScene(parent, book, book.get(ref), preferredPlace);
  return tx => addScene(tx, ref, choice());
}

export function sceneForm(parent, book, ref) {
  sceneUses(parent, book, ref);
  const scene = book.get(ref);
  const titles = words(parent, book, 'sceneName', 'Szenenname', {key: scene.title});
  const location = select(parent, 'place', 'Schauplatz', choices(book, book.refs('location')), scene.location);
  let entries;
  const supported = book.schema.$defs.scene.properties.onEnter?.propertyNames?.enum;
  if (supported) {
    const setup = optional(parent, 'Ereignisse beim Betreten');
    const captions = {first:'Erster Besuch', reentry:'Wiedersehen', direct:'Direkter Einstieg', resume:'Spielstand fortsetzen', replay:'Erneut spielen', restart:'Neustart'};
    const events = [['', 'Kein Ereignis'], ...choices(book, book.refs('event'))];
    entries = supported.map(k => [k, select(setup, 'onEnter.' + k, captions[k] ?? k, events, scene.onEnter?.[k])]);
  }
  return tx => editScene(tx, ref, {titles: titles(), location: location.value,
    onEnter: entries && Object.fromEntries(entries.filter(([, el]) => el.value).map(([k, el]) => [k, el.value]))
  });
}

export function detachForm(parent, book, chapter, scene) {
  parent.append(node('p', `„${book.name(scene)}“ aus „${book.name(chapter)}“ lösen? Die Szenendatei bleibt im Projekt und kann erneut zugewiesen werden.`));
  parent.append(node('small', `Einstiege für diese Szene werden aus der Kapitelliste entfernt. Verbleibende Ausgänge prüft die Engine.`));
  return tx => detachScene(tx, chapter, scene);
}
