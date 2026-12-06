import {t} from '../i18n.js';
import {node, languageName} from '../display.js';

// Small, native controls shared by the story dialogs. No persistence or domain
// decisions here. Hidden alternatives are also disabled for form validation.
export function action(text, onclick, style) {
  const b = node('button', text, style);
  b.type = 'button';
  b.onclick = onclick;
  return b;
}

export function input(parent, name, label, value = '', options = {}) {
  const field = node(options.multiline ? 'textarea' : 'input');
  if (!options.multiline) field.type = options.type ?? 'text';
  if (field.type === 'number') field.step = 'any';
  field.name = name;
  field.value = value;
  field.required = options.required ?? true;
  const wrapper = node('label', label);
  wrapper.append(field);
  parent.append(wrapper);
  return field;
}

export function select(parent, name, label, choices, value) {
  const field = node('select');
  field.name = name;
  for (const [id, title] of choices) field.add(new Option(title, id));
  if ([...field.options].some(o => o.value === value)) field.value = value;
  const wrapper = node('label', label);
  wrapper.append(field);
  parent.append(wrapper);
  return field;
}

export function optional(parent, title) {
  const section = node('details', null, 'fold');
  section.append(node('summary', title));
  parent.append(section);
  return section;
}

export function group(parent, legend) {
  const box = node('fieldset', null, 'story-fields');
  if (legend) box.append(node('legend', legend));
  parent.append(box);
  return box;
}

export function toggleGroup(box, visible) { box.hidden = box.disabled = !visible; }

export function wordFields(parent, book, name, caption, {key, initial = '', values, separateCaption=false, multiline = false, required = true} = {}) {
  const inputs = new Map();
  const tags = [book.language, ...book.languages.filter(tag => tag !== book.language)];
  let more;
  for (const tag of tags) {
    const main = tag === book.language;
    if (!main && !more) {
      more = optional(parent, separateCaption?t('chapters.translations'):t('story.translations',{field:caption}));
      if(!separateCaption)more.append(node('p', t('story.translationHint'), 'subtle'));
    }
    const value = values ? values[tag] : key ? book.table(tag)[key] : undefined;
    const language = languageName(tag);
    const field = input(main ? parent : more, `${name}.${tag}`, main && !separateCaption ? t('story.projectField',{field:caption,language}) : language,
      typeof value === 'string' ? value : main ? initial : '', {required: main && required, multiline});
    field.lang = tag;
    inputs.set(tag, field);
  }
  return inputs;
}

export function words(parent, book, name, caption, options) {
  const inputs=wordFields(parent,book,name,caption,options);
  return () => Object.fromEntries([...inputs].map(([tag, el]) => [tag, el.value.trim()]));
}

export const choices = (book, refs) => refs.map(ref => [ref, book.name(ref)]);
export const mediaChoices = (book, refs) => refs.map(ref => [ref, ref.startsWith('asset:') ? ref.slice(6).replaceAll('-', ' ') : book.name(ref)]);
export const locationSelect=(host,book,ref,label=t('chapters.location'))=>select(host,'place',label,choices(book,book.refs('location')),ref);

export function sceneUses(parent, book, scene) {
  const chapters = book.chaptersOf(scene);
  if (chapters.length > 1) parent.append(node('p',
    t('scene.shared',{chapters:chapters.map(ref => book.name(ref)).join(', ')}),
    'warning'));
}
