import {t, problem} from '../i18n.js';
import {required} from './change-set.js';
import {NAMES_FILE} from './names.js';

function assertMember(chapter, ref) {
  if (!chapter.scenes.includes(ref)) throw problem('chapters.notMember');
}

function ensureProfile(tx, chapterRef, sceneRef) {
  const chapter = tx.update(chapterRef);
  const existing = chapter.profiles.find(ref => tx.doc(ref).scene === sceneRef);
  if (existing) return existing;
  const profile = tx.create('profile', `${chapter.id}-${tx.doc(sceneRef).id}`, {
    chapter: chapterRef, scene: sceneRef, flags: {}
  });
  chapter.profiles.push(profile);
  return profile;
}

export function startAt(tx, chapterRef, sceneRef) {
  const chapter = tx.update(chapterRef);
  assertMember(chapter, sceneRef);
  // Preserve custom entry points, supplied items and flags on existing profiles.
  if (chapter.entryScene !== sceneRef || !chapter.entryProfile) chapter.entryProfile = ensureProfile(tx, chapterRef, sceneRef);
  chapter.entryScene = sceneRef;
}

export function chapterTitles(book,ref) {
  const key=book.get(ref).title,legacy=book.files.get(NAMES_FILE).data.chapterTitles?.[ref];
  return Object.fromEntries(book.languages.map(tag=>{
    const text=key?book.table(tag)[key]:legacy?.[tag];
    return [tag,typeof text==='string'?text:tag===book.language?book.name(ref):''];
  }));
}

export function setChapterName(tx, ref, titles) {
  if (tx.book.schema.$defs.chapter.properties.title) {
    const chapter = tx.update(ref);
    chapter.title = tx.text(ref, 'title', titles, chapter.title);
  } else {
    // Older runtimes have no chapter.title. Keep their Studio-only names out of the package.
    tx.alias(ref, titles[tx.book.language]);
    const meta=tx.edit(NAMES_FILE);
    if(tx.book.languages.length>1 || meta.chapterTitles?.[ref])
      (meta.chapterTitles??={})[ref]={...meta.chapterTitles?.[ref],...titles};
  }
}

export function editScene(tx, ref, {titles, location, onEnter}) {
  if (tx.doc(location).kind !== 'location') throw problem('chapters.choosePlace');
  const scene = tx.update(ref);
  scene.title = tx.text(ref, 'title', titles, scene.title);
  scene.location = location;
  if (onEnter !== undefined) {
    if (Object.keys(onEnter).length) scene.onEnter = onEnter;
    else delete scene.onEnter;
  }
  return {chapter: null, scene: ref};
}

export function addScene(tx, chapterRef, choice) {
  const chapter = tx.update(chapterRef);
  let scene = choice.existing;
  if (scene) {
    if (tx.doc(scene).kind !== 'scene' || chapter.scenes.includes(scene)) throw problem('chapters.alreadyAssigned');
  } else {
    scene = tx.create('scene', required(choice.titles[tx.book.language], t('chapters.sceneName')), {objects: []});
    editScene(tx, scene, choice);
  }
  chapter.scenes.push(scene);
  ensureProfile(tx, chapterRef, scene);
  return {chapter: chapterRef, scene};
}

export function createChapter(tx, {titles, choice}) {
  const ref = tx.create('chapter', required(titles[tx.book.language], t('chapters.name')), {scenes: [], profiles: [], flags: {}});
  setChapterName(tx, ref, titles);
  tx.update(tx.manifest.entryGame).chapters.push(ref);
  const target = addScene(tx, ref, choice);
  // Global HUD conditions apply in each chapter. Start their local switches off;
  // never copy progress, onEnter events or objectives from the source chapter.
  const chapter = tx.update(ref);
  for (const [call] of tx.book.calls(tx.book.game, {chapter: ref, scene: target.scene})) {
    if (['core:flag', 'core:set-flag'].includes(call.type)) chapter.flags[call.params.key] = false;
  }
  startAt(tx, ref, target.scene);
  return target;
}

export function detachScene(tx, ref, scene) {
  const chapter = tx.update(ref);
  assertMember(chapter, scene);
  if (scene === chapter.entryScene) throw problem('chapters.changeEntry');
  chapter.scenes = chapter.scenes.filter(s => s !== scene);
  chapter.profiles = chapter.profiles.filter(p => tx.doc(p).scene !== scene);
  // The scene and profiles remain registered. The Engine checks incoming exits.
  return {view: 'chapters', ref, detail:'scenes'};
}
