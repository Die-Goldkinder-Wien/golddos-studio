import {node, pretty} from '../display.js';
import {slug} from './change-set.js';
import {saveFigure, placeFigure, promoteFigure} from './figures.js';
import {changeInteraction} from './encounters.js';
import {action, choices, group, input, mediaChoices, optional, sceneUses, select, toggleGroup, words} from './form.js';

function animationFields(parent, book, sprite) {
  const animations = choices(book, book.refs('animation'));
  if (!animations.length) return () => undefined;
  const section = optional(parent, 'Animationszustände');
  const states = new Map();
  const list = node('div');
  section.append(list);
  const first = select(section, 'initialState', 'Startzustand', [['', 'Keiner']]);
  function add(id, ref) {
    states.set(id, select(list, `animation.${id}`, pretty(id), animations, ref));
    const old = first.value;
    first.replaceChildren(...[...states.keys()].map(k => new Option(pretty(k), k)));
    if (states.has(old)) first.value = old;
  }
  for (const [id, ref] of Object.entries(sprite?.states ?? {})) add(id, ref);
  if (sprite) first.value = sprite.initial;
  const name = input(section, 'stateName', 'Neuer Zustand (z. B. Winken)', '', {required: false});
  section.append(action('Zustand hinzufügen', () => {
    if (!name.value.trim()) {name.focus(); return;}
    const id = slug(name.value);
    if (!states.has(id)) add(id, animations[0][0]);
    states.get(id).focus();
    name.value = '';
  }));
  return () => {
    if (name.value.trim()) throw Error('Übernimm den neuen Zustand mit „Zustand hinzufügen“.');
    return states.size ? {...sprite, initial: first.value, states: Object.fromEntries([...states].map(([id, field]) => [id, field.value]))} : undefined;
  };
}

export function figureForm(parent, book, ref) {
  const template = ref && book.get(ref).template;
  if (!book.images().length) throw Error('Eine Figur benötigt ein registriertes Bild.');
  if (ref) parent.append(node('p', 'Du bearbeitest die gemeinsame Vorlage. Lokale Abweichungen einzelner Auftritte bleiben erhalten.', 'subtle'));
  const name = input(parent, 'figureName', 'Name der Figur in Studio', ref ? book.name(ref) : '');
  const art = select(parent, 'asset', 'Grundbild', mediaChoices(book, book.images()), template?.asset);
  const size = node('div', null, 'form-grid');
  parent.append(size);
  const w = input(size, 'width', 'Breite', template?.width ?? 80, {type: 'number'});
  const h = input(size, 'height', 'Höhe', template?.height ?? 140, {type: 'number'});
  const sprite = template?.model ? () => undefined : animationFields(parent, book, template?.sprite);
  const speaker = ref && book.speakerOf(ref);
  let speakerNames;
  if (speaker) {
    const section = optional(parent, 'Name im Gespräch');
    section.append(node('p', 'Dieser Name gilt in allen Gesprächen mit derselben Sprechrolle.', 'subtle'));
    speakerNames = words(section, book, 'speakerName', 'Sprechername', {key: book.get(speaker).name});
  }
  return tx => saveFigure(tx, ref, {name: name.value, asset: art.value, width: w.value, height: h.value, sprite: sprite(), speakerNames: speakerNames?.()});
}

export function promotionForm(parent, book, scene, id) {
  sceneUses(parent, book, scene);
  parent.append(node('p', `Grundbild, Größe und Animationen von „${pretty(id)}“ werden wiederverwendbar. Position und Aktionen dieses Auftritts bleiben erhalten.`));
  const name = input(parent, 'figureName', 'Name der neuen Vorlage', pretty(id));
  return tx => promoteFigure(tx, scene, id, name.value);
}

export function placementForm(parent, book, chapter, scene, figure) {
  const characters = book.characters();
  if (!characters.length) throw Error('Lege zuerst unter „Figuren“ eine Vorlage an oder übernimm eine Figur aus einer vorhandenen Szene.');
  const actor = select(parent, 'figure', 'Figurenvorlage', choices(book, characters), figure);
  const visits = book.game.chapters.flatMap(c => book.get(c).scenes.map(s => [
    JSON.stringify([c, s]), `${book.name(c)} › ${book.name(s)}`
  ]));
  const target = select(parent, 'visit', 'Szene für diesen Auftritt', visits, JSON.stringify([chapter, scene]));
  const usage = node('div'); parent.append(usage);
  const showUsage = () => {usage.replaceChildren(); sceneUses(usage, book, JSON.parse(target.value)[1]);};
  target.onchange = showUsage; showUsage();
  parent.append(node('small', 'Die Figur erscheint mittig in der Szene. Anschließend kannst du sie verschieben und ihre Aktion festlegen.'));
  return tx => {
    const [ch, sc] = JSON.parse(target.value);
    return {...placeFigure(tx, sc, actor.value), chapter: ch};
  };
}

export function interactionForm(parent, book, scene, id) {
  sceneUses(parent, book, scene);
  const obj = book.get(scene).objects.find(o => o.id === id);
  const template = obj.entity && book.get(obj.entity).template;
  const current = obj.action ?? template?.action;
  const currentDialogue = current?.type === 'core:dialogue' ? current.params.dialogue : null;
  const currentText = current?.type === 'core:feedback' ? current.params.text : null;
  const describe = currentDialogue ? `Dialog „${book.name(currentDialogue)}“` : currentText ? `„${book.table()[currentText]}“`
    : current?.params.event ? `Ereignis „${book.name(current.params.event)}“`
    : current?.params.scene ? `Wechsel nach „${book.name(current.params.scene)}“` : current?.type ?? 'Keine';
  parent.append(node('p', `Aktuell beim Anklicken: ${describe}${obj.entity && !obj.action ? ' (aus der Vorlage)' : ''}.`, 'subtle'));
  const labelKey = obj.label ?? template?.label;
  const labels = words(optional(parent, 'Beschriftung im Spiel'), book, 'actionLabel', 'Aktionsbeschriftung', {key: labelKey});
  const modes = [];
  if (book.supports('dialogue')) modes.push(['new', 'Eigenen Dialog schreiben']);
  if (book.refs('dialogue').length) modes.push(['existing', 'Vorhandenen Dialog zuweisen']);
  if (book.info.capabilities.some(c => c.id === 'core:feedback')) modes.push(['feedback', 'Kurze Meldung anzeigen']);
  if (book.refs('event').length) modes.push(['event', 'Ereignis auslösen']);
  if (book.exitsFrom(scene).length) modes.push(['transition', 'Zu einer Szene wechseln']);
  if (obj.entity) modes.push(['inherit', 'Aktion der Vorlage verwenden']);
  if (!modes.length) throw Error('Dieses Projektschema unterstützt keine Dialoge oder Kurzmeldungen.');
  const mode = select(parent, 'mode', 'Neue Aktion für diesen Auftritt', modes);
  const fresh = group(parent);
  const assignedSpeaker = obj.sprite?.speaker ?? (obj.entity && book.speakerOf(obj.entity));
  const speaker = select(fresh, 'speaker', 'Wer spricht?', [['', 'Diese Figur'], ...choices(book, book.refs('speaker'))], assignedSpeaker);
  fresh.append(node('small', 'Jede Zeile ist ein Gesprächsschritt. Im Spiel geht es mit „Weiter“ zur nächsten Zeile.'));
  const lines = words(fresh, book, 'line', 'Dialogtext', {multiline: true});
  const reuse = group(parent);
  const dialogue = select(reuse, 'dialogue', 'Gespräch', choices(book, book.refs('dialogue')), currentDialogue);
  const short = group(parent);
  const message = words(short, book, 'message', 'Wortlaut', {key: currentText, multiline: true});
  const evt = group(parent);
  const event = select(evt, 'event', 'Ereignis', choices(book, book.refs('event')), current?.params.event);
  const exit = group(parent);
  const destination = select(exit, 'destination', 'Zielszene', choices(book, book.exitsFrom(scene)), current?.params.scene);
  const change = () => {
    toggleGroup(fresh, mode.value === 'new');
    toggleGroup(reuse, mode.value === 'existing');
    toggleGroup(short, mode.value === 'feedback');
    toggleGroup(evt, mode.value === 'event');
    toggleGroup(exit, mode.value === 'transition');
  };
  mode.onchange = change; change();
  return tx => {
    const names = labels();
    const changed = book.languages.some(tag => names[tag] !== (book.table(tag)[labelKey] ?? ''));
    return changeInteraction(tx, scene, id, {
      mode: mode.value, speaker: speaker.value, dialogue: dialogue.value, event: event.value, destination: destination.value,
      words: mode.value === 'new' ? lines() : message(), labels: changed ? names : undefined
    });
  };
}
