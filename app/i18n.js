// Presentation only. PHP renders the initial shell and serves one catalogue per language.
export let uiLanguage = document.documentElement.lang === 'en' ? 'en' : 'de';

async function load(language) {
  const response = await fetch(new URL(`./locales/${language}.json`, import.meta.url));
  if (!response.ok) throw Error(`Studio: ${response.status} (${language})`);
  return response.json();
}

let catalogue = await load(uiLanguage);

export function t(key, values = {}, fallback = key) {
  const dot = key.indexOf('.');
  const template = catalogue[key.slice(0, dot)]?.[key.slice(dot + 1)];
  if (typeof template !== 'string') return fallback;
  return template.replace(/\{(\w+)\}/g, (token, name) => Object.hasOwn(values, name) ? values[name] : token);
}

// Keep Studio diagnostics readable when an author switches language after an error.
// Engine, browser and OS diagnostics retain their original technical detail.
export function problem(messageKey, values = {}) {
  return Object.assign(Error(t(messageKey, values)), {messageKey, values});
}
export const errorText = e => e.messageKey ? t(e.messageKey, e.values, e.message) : e.message;

// Bind to the actual text node: if a status is replaced or a view is discarded,
// its translation goes away with it. Never match or replace arbitrary game text.
const labels = new WeakMap();
export function liveText(format) {
  const text = document.createTextNode(format());
  labels.set(text, format);
  return text;
}
export function present(element, format) { element.replaceChildren(liveText(format)); }

for (const el of document.querySelectorAll('[data-t]')) {
  labels.set(el.firstChild, () => t(el.dataset.t));
}

export async function setUiLanguage(language) {
  if (!['de','en'].includes(language) || language === uiLanguage) return;
  catalogue = await load(language);
  uiLanguage = document.documentElement.lang = language;
  const path = new URL('.', import.meta.url).pathname;
  try { document.cookie = `golddos_studio_ui=${language}; Path=${path}; Max-Age=31536000; SameSite=Lax`; }
  catch { /* With cookies blocked, the choice still applies in this tab. */ }
  for (const name of ['aria-label', 'title', 'alt', 'placeholder']) {
    for (const el of document.querySelectorAll(`[data-t-${name}]`)) {
      el.setAttribute(name, t(el.getAttribute(`data-t-${name}`)));
    }
  }
  const walker = document.createTreeWalker(document, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const text = walker.currentNode, format = labels.get(text);
    if (format) text.data = format();
  }
}
