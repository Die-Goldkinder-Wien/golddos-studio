import {problem} from '../i18n.js';
import {findObject, speakerFor} from './figures.js';
import {pickup} from './inventory.js';

// Defaults written to GAME locale files: always use the project's language tag.
const dialogueControls = {
  de: ['Weiter', 'Gespräch beenden'],
  en: ['Continue', 'End conversation']
};

export function ensureControls(tx) {
  for (const [tag, path] of Object.entries(tx.manifest.locales.files)) {
    const defaults = dialogueControls[tag.split('-')[0]] ?? (tag === tx.book.language ? dialogueControls.en : null);
    if (!defaults) continue;
    ['engine.next', 'engine.cancel'].forEach((key, index) => {
      if (!Object.hasOwn(tx.read(path), key)) tx.edit(path)[key] = defaults[index];
    });
  }
}

function writeDialogue(tx, scene, obj, input) {
  const lines = Object.fromEntries(tx.book.languages.map(tag => [
    tag, (input.words[tag] ?? '').split(/\r?\n/).map(s => s.trim()).filter(Boolean)
  ]));
  const length = lines[tx.book.language].length;
  if (!length) throw problem('dialogue.empty');
  for (const translated of Object.values(lines)) {
    if (translated.length && translated.length !== length) throw problem('dialogue.lineMismatch');
  }
  const speaker = speakerFor(tx, obj, input.speaker);
  const ref = tx.create('dialogue', `${tx.doc(scene).id}-${obj.id}`, {entry: 'satz-1', nodes: {}});
  const dialogue = tx.update(ref);
  for (let i = 0; i < length; i++) {
    const id = `satz-${i + 1}`;
    const values = Object.fromEntries(tx.book.languages.map(tag => [tag, lines[tag][i] ?? '']));
    dialogue.nodes[id] = {speaker, text: tx.text(ref, id, values)};
    if (i + 1 < length) dialogue.nodes[id].next = `satz-${i + 2}`;
  }
  ensureControls(tx);
  return ref;
}

// Edit exactly one raw instance. Never rewrite a shared dialogue or entity
// template because an author wants a different encounter on a later visit.
export function changeInteraction(tx, scene, id, input) {
  const obj = findObject(tx, scene, id);
  // An inherited key belongs to the template, even if the template is its only
  // explicit referrer. A new local label must get its own key.
  if (input.labels) obj.label = tx.text(scene, `${id}.aktion`, input.labels, obj.label);
  switch (input.mode) {
    case 'pickup':
      pickup(tx,scene,obj,input.item);break;
    case 'view':
    case 'puzzle': {
      const type=input.mode==='view'?'core:open-view':'core:solve';
      tx.capability(type);obj.action={type,params:{[input.mode]:input.target}};break;
    }
    case 'inherit':
      if (!obj.entity) throw problem('dialogue.noTemplate');
      delete obj.action;
      break;
    case 'feedback': {
      tx.capability('core:feedback');
      const key = tx.text(scene, `${id}.meldung`, input.words);
      obj.action = {type: 'core:feedback', params: {text: key}};
      break;
    }
    case 'event':
      if (!tx.has(input.event, 'event')) throw problem('dialogue.chooseEvent');
      tx.capability('core:run-event');
      obj.action = {type: 'core:run-event', params: {event: input.event}};
      break;
    case 'transition':
      if (!tx.book.exitsFrom(scene).includes(input.destination)) throw problem('dialogue.invalidTarget');
      tx.capability('core:transition');
      obj.action = {type: 'core:transition', params: {scene: input.destination}};
      break;
    case 'new':
    case 'existing': {
      tx.capability('core:dialogue');
      const ref = input.mode === 'new' ? writeDialogue(tx, scene, obj, input) : input.dialogue;
      if (!tx.has(ref, 'dialogue')) throw problem('dialogue.choose');
      obj.action = {type: 'core:dialogue', params: {dialogue: ref}};
      break;
    }
    default: throw problem('dialogue.chooseAction');
  }
  return {scene, object: id};
}
