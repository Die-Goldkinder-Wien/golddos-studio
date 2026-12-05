import {t, problem} from '../i18n.js';
import {NAMES_FILE} from './names.js';
import {positive, required, slug, unique} from './change-set.js';

const visualFields = ['asset', 'width', 'height', 'anchor', 'sprite', 'model'];

function makeCharacter(tx, name, template) {
  name = required(name, t('figures.name'));
  const ref = tx.create('entity', name, {category: 'character', template});
  const nameKey = tx.text(ref, 'name', Object.fromEntries(tx.book.languages.map(tag => [tag, name])));
  // A context-free default for new appearances. Story-specific actions stay local.
  tx.capability('core:feedback');
  template.label = nameKey;
  template.action = {type: 'core:feedback', params: {text: nameKey}};
  tx.alias(ref, name);
  return ref;
}

export function saveFigure(tx, ref, {name, asset, width, height, sprite, speakerNames}) {
  if (!tx.book.images().includes(asset)) throw problem('figures.chooseImage');
  if (!ref) ref = makeCharacter(tx, name, {});
  const template = tx.update(ref).template;
  Object.assign(template, {asset, width: positive(width, t('common.width')), height: positive(height, t('common.height'))});
  if (sprite === null) delete template.sprite;
  else if (sprite !== undefined) template.sprite = sprite;
  if (speakerNames) {
    const speaker = tx.book.speakerOf(ref);
    if (speaker) tx.update(speaker).name = tx.text(speaker, 'name', speakerNames, tx.doc(speaker).name);
  }
  tx.alias(ref, name);
  return {view: 'figures', ref, detail:'look'};
}

export function promoteFigure(tx, sceneRef, objectId, name, category='character') {
  const obj = findObject(tx, sceneRef, objectId);
  if (obj.entity) throw problem('figures.alreadyTemplate');
  const template = {};
  for (const key of visualFields) {
    if (Object.hasOwn(obj, key)) {
      template[key] = obj[key];
      delete obj[key];
    }
  }
  if(category==='character')obj.entity = makeCharacter(tx, name, template);
  else {
    const ref=tx.create('entity',name,{category,template});
    const label=tx.text(ref,'name',Object.fromEntries(tx.book.languages.map(tag=>[tag,name])));
    tx.capability('core:feedback');Object.assign(template,{label,action:{type:'core:feedback',params:{text:label}}});
    tx.alias(ref,name);obj.entity=ref;
  }
  // Keep the original instance ID, transform, verb set, action and conditions:
  // existing staging/events still target precisely the same object.
  return {scene: sceneRef, object: objectId};
}

export function placeFigure(tx, sceneRef, entity) {
  const figure = tx.doc(entity);
  if (figure.kind !== 'entity') throw problem('figures.chooseTemplate');
  const scene = tx.update(sceneRef);
  const location = tx.doc(scene.location);
  const id = unique(slug(figure.id), k => scene.objects.some(o => o.id === k));
  scene.objects.push({id, entity, x: Math.round(location.width / 2), y: Math.round(location.height * 0.75)});
  return {scene: sceneRef, object: id};
}

export function findObject(tx, scene, id) {
  const obj = tx.update(scene).objects.find(o => o.id === id);
  if (!obj) throw problem('figures.missing');
  return obj;
}

export function speakerFor(tx, obj, chosen) {
  if (chosen) {
    if (tx.doc(chosen).kind !== 'speaker') throw problem('figures.chooseSpeaker');
    return chosen;
  }
  const names = tx.read(NAMES_FILE);
  const inherited = (obj.sprite ?? (obj.entity && tx.doc(obj.entity).template.sprite))?.speaker;
  const mapped = obj.entity && names.speakers?.[obj.entity];
  if (inherited) return inherited;
  if (mapped && Object.hasOwn(tx.manifest.definitions, mapped)) return mapped;
  const name = obj.entity ? tx.book.name(obj.entity) : obj.id;
  const speaker = tx.create('speaker', name, {});
  tx.update(speaker).name = tx.text(speaker, 'name', Object.fromEntries(tx.book.languages.map(tag => [tag, name])));
  if (obj.entity) (tx.edit(NAMES_FILE).speakers ??= {})[obj.entity] = speaker;
  return speaker;
}
