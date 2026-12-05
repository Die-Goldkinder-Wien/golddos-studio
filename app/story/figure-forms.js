import {t, problem} from '../i18n.js';
import {node, pretty} from '../display.js';
import {slug} from './change-set.js';
import {saveFigure, placeFigure, promoteFigure} from './figures.js';
import {changeInteraction} from './encounters.js';
import {transitionFields} from '../editors/transition-target.js';
import {action, choices, group, input, mediaChoices, optional, sceneUses, select, toggleGroup, words} from './form.js';

function animationFields(parent, book, sprite) {
  const animations = choices(book, book.refs('animation'));
  if (!animations.length) return () => undefined;
  const section = optional(parent, t('figures.states'));
  const states = new Map();
  const list = node('div');
  section.append(list);
  const first = select(section, 'initialState', t('figures.initialState'), [['', t('figures.noState')]]);
  function add(id, ref) {
    states.set(id, select(list, `animation.${id}`, pretty(id), animations, ref));
    const old = first.value;
    first.replaceChildren(...[...states.keys()].map(k => new Option(pretty(k), k)));
    if (states.has(old)) first.value = old;
  }
  for (const [id, ref] of Object.entries(sprite?.states ?? {})) add(id, ref);
  if (sprite) first.value = sprite.initial;
  const name = input(section, 'stateName', t('figures.newState'), '', {required: false});
  section.append(action(t('figures.addState'), () => {
    if (!name.value.trim()) {name.focus(); return;}
    const id = slug(name.value);
    if (!states.has(id)) add(id, animations[0][0]);
    states.get(id).focus();
    name.value = '';
  }));
  return () => {
    if (name.value.trim()) throw problem('figures.confirmState');
    return states.size ? {...sprite, initial: first.value, states: Object.fromEntries([...states].map(([id, field]) => [id, field.value]))} : undefined;
  };
}

export function figureForm(parent, book, ref) {
  const template = ref && book.get(ref).template;
  if (!book.images().length) throw problem('figures.requiresImage');
  if (ref) parent.append(node('p', t('figures.sharedHint'), 'subtle'));
  const name = input(parent, 'figureName', t('figures.studioName'), ref ? book.name(ref) : '');
  const art = select(parent, 'asset', t('scene.baseImage'), mediaChoices(book, book.images()), template?.asset);
  const size = node('div', null, 'form-grid');
  parent.append(size);
  const w = input(size, 'width', t('common.width'), template?.width ?? 80, {type: 'number'});
  const h = input(size, 'height', t('common.height'), template?.height ?? 140, {type: 'number'});
  const sprite = template?.model ? () => undefined : animationFields(parent, book, template?.sprite);
  const speaker = ref && book.speakerOf(ref);
  let speakerNames;
  if (speaker) {
    const section = optional(parent, t('figures.dialogueName'));
    section.append(node('p', t('figures.speakerHint'), 'subtle'));
    speakerNames = words(section, book, 'speakerName', t('figures.speakerName'), {key: book.get(speaker).name});
  }
  return tx => saveFigure(tx, ref, {name: name.value, asset: art.value, width: w.value, height: h.value, sprite: sprite(), speakerNames: speakerNames?.()});
}

export function promotionForm(parent, book, scene, id, prop=false) {
  sceneUses(parent, book, scene);
  parent.append(node('p', t('figures.promoteHint',{name:pretty(id)})));
  const name = input(parent, 'figureName', t('figures.templateName'), pretty(id));
  const category=prop&&select(parent,'category',t('objects.role'),['object','collectible','area','exit'].map(k=>[k,t(`objects.${k}`)]));
  return tx => promoteFigure(tx, scene, id, name.value,prop?category.value:'character');
}

export function placementForm(parent, book, chapter, scene, figure, objects=false,here=false) {
  const prop = objects || (figure && book.get(figure).category!=='character');
  const characters = prop ? book.objects() : book.characters();
  if (!characters.length) throw problem(prop?'objects.noProps':'figures.noTemplates');
  const actor = select(parent, 'figure', t(prop?'editors.prop':'figures.template'), choices(book, characters), figure);
  if(here)return tx=>({...placeFigure(tx,scene,actor.value),chapter});
  const visits = book.game.chapters.flatMap(c => book.get(c).scenes.map(s => [
    JSON.stringify([c, s]), `${book.name(c)} › ${book.name(s)}`
  ]));
  for(const s of book.refs('scene'))if(!book.chaptersOf(s).length)visits.push([JSON.stringify([null,s]),book.name(s)]);
  const target = select(parent, 'visit', t('figures.visit'), visits, JSON.stringify([chapter, scene]));
  const usage = node('div'); parent.append(usage);
  const showUsage = () => {usage.replaceChildren(); sceneUses(usage, book, JSON.parse(target.value)[1]);};
  target.onchange = showUsage; showUsage();
  parent.append(node('small', t('figures.placementHint')));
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
  const describe = currentDialogue ? t('dialogue.currentDialogue',{name:book.name(currentDialogue)})
    : currentText ? t('dialogue.currentMessage',{text:book.table()[currentText]})
    : current?.params.event ? t('dialogue.currentEvent',{name:book.name(current.params.event)})
    : current?.params.scene ? t('dialogue.currentTransition',{name:book.name(current.params.scene)}) : current?.type ?? t('common.none');
  parent.append(node('p', t(obj.entity && !obj.action ? 'dialogue.inherited' : 'dialogue.current',{action:describe}), 'subtle'));
  const labelKey = obj.label ?? template?.label;
  const labels = words(optional(parent, t('dialogue.inGameLabel')), book, 'actionLabel', t('dialogue.actionLabel'), {key: labelKey});
  const modes = [];
  if (book.supports('dialogue')) modes.push(['new', t('dialogue.new')]);
  if (book.refs('dialogue').length) modes.push(['existing', t('dialogue.existing')]);
  if (book.info.capabilities.some(c => c.id === 'core:feedback')) modes.push(['feedback', t('dialogue.feedback')]);
  if (book.refs('event').length) modes.push(['event', t('dialogue.event')]);
  const puzzles=book.refs('puzzle').filter(r=>book.chaptersOf(scene).every(c=>book.get(c).puzzles?.includes(r)));
  if (book.refs('view').length)modes.push(['view',t('rules.open-view')]);
  if (puzzles.length)modes.push(['puzzle',t('rules.solve')]);
  if (book.refs('item').length)modes.push(['pickup',t('objects.pickup')]);
  if (book.exitsFrom(scene).length) modes.push(['transition', t('dialogue.transition')]);
  if (obj.entity) modes.push(['inherit', t('dialogue.inherit')]);
  if (!modes.length) throw problem('dialogue.unsupported');
  const activeMode={'core:transition':'transition','core:dialogue':'existing','core:feedback':'feedback',
    'core:run-event':'event','core:open-view':'view','core:solve':'puzzle'}[current?.type];
  if(current&&!modes.some(([id])=>id===activeMode))modes.unshift(['keep',t('scene.keepAction')]);
  const mode = select(parent, 'mode', t('dialogue.mode'), modes,activeMode);
  const fresh = group(parent);
  const assignedSpeaker = obj.sprite?.speaker ?? (obj.entity && book.speakerOf(obj.entity));
  const speaker = select(fresh, 'speaker', t('dialogue.speaker'), [['', t('dialogue.thisFigure')], ...choices(book, book.refs('speaker'))], assignedSpeaker);
  fresh.append(node('small', t('dialogue.lineHint')));
  const lines = words(fresh, book, 'line', t('dialogue.lines'), {multiline: true});
  const reuse = group(parent);
  const dialogue = select(reuse, 'dialogue', t('dialogue.conversation'), choices(book, book.refs('dialogue')), currentDialogue);
  const short = group(parent);
  const message = words(short, book, 'message', t('dialogue.message'), {key: currentText, multiline: true});
  const evt = group(parent);
  const event = select(evt, 'event', t('dialogue.selectEvent'), choices(book, book.refs('event')), current?.params.event);
  const detail=group(parent),view=select(detail,'view',t('rules.param-view'),choices(book,book.refs('view')),current?.params.view);
  const solve=group(parent),puzzle=select(solve,'puzzle',t('rules.param-puzzle'),choices(book,puzzles),current?.params.puzzle);
  const take=group(parent),item=select(take,'item',t('objects.items'),choices(book,book.refs('item')));
  take.append(node('p',t('objects.pickupHint'),'subtle'));
  const exit = group(parent);
  const transition=transitionFields(exit,book,scene,current?.type==='core:transition'?current.params:{});
  const change = () => {
    toggleGroup(fresh, mode.value === 'new');
    toggleGroup(reuse, mode.value === 'existing');
    toggleGroup(short, mode.value === 'feedback');
    toggleGroup(evt, mode.value === 'event');
    toggleGroup(detail,mode.value==='view');toggleGroup(solve,mode.value==='puzzle');toggleGroup(take,mode.value==='pickup');
    toggleGroup(exit, mode.value === 'transition');
  };
  mode.onchange = change; change();
  return tx => {
    const names = labels();
    const changed = book.languages.some(tag => names[tag] !== (book.table(tag)[labelKey] ?? ''));
    return changeInteraction(tx, scene, id, {
      mode: mode.value, speaker: speaker.value, dialogue: dialogue.value, event: event.value, transition:mode.value==='transition'?transition():undefined,
      item:item.value,target:mode.value==='view'?view.value:puzzle.value,
      words: mode.value === 'new' ? lines() : message(), labels: changed ? names : undefined
    });
  };
}
