// Presentation-only labels. Stored IDs, language tags and contract values stay intact.
import {t, uiLanguage, present} from './i18n.js';
export const $ = id => document.getElementById(id);
export function node(tag,text,className) {
  const el=document.createElement(tag);
  if(typeof text==='function')present(el,text);
  else if(text!=null)el.textContent=text;
  if(className)el.className=className;
  return el;
}
export function inspectorHeading(title) {
  const heading=$('inspectorHeading').content.firstElementChild.cloneNode(true);
  heading.append(node('h2',title));
  return heading;
}
export function pretty(value) {
  const words=String(value??'').replace(/^\w+:/,'').replace(/[-_.]+/g,' ').trim();
  return words.replace(/(^|\s)\p{L}/gu,letter=>letter.toUpperCase());
}
export function languageName(tag) {
  try {return new Intl.DisplayNames([uiLanguage],{type:'language'}).of(tag);}catch{return tag;}
}
export const labelOf = value => t(`labels.${value}`, {}, value);

// Keep the stored option value independent from its (possibly live) caption.
export function option(caption, value) {
  const el = new Option('', value);
  if (typeof caption === 'function') present(el, caption);
  else el.text = caption;
  return el;
}
