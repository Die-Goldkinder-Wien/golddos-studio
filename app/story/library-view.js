import {$, node} from '../display.js';
import {publishedRoot} from '../workflow.js';
import {action} from './form.js';

export const sections = {
  chapters: {title: 'Kapitel & Szenen', add: 'Kapitel anlegen', lead: 'Jedes Kapitel hat eine Startszene. Weitere Szenen kannst du neu anlegen oder mit anderen Kapiteln teilen.'},
  places: {title: 'Schauplätze', add: 'Schauplatz anlegen', lead: 'Ein Schauplatz ist die gemeinsame Kulisse. Was dort geschieht, bestimmst du in den einzelnen Szenen.'},
  figures: {title: 'Figuren', add: 'Figur anlegen', lead: 'Die Vorlage liefert das Aussehen. Position und Aktionen kannst du für jeden Auftritt einzeln festlegen.'}
};

function row(title, detail, actions) {
  const el = node('div', null, 'story-row');
  const copy = node('div');
  copy.append(node('strong', title), node('small', detail));
  const buttons = node('div', null, 'story-buttons');
  buttons.append(...actions);
  el.append(copy, buttons);
  return el;
}

function visits(book, scenes, ctl) {
  const rows = [];
  for (const scene of scenes) {
    const chapters = book.chaptersOf(scene);
    if (!chapters.length) rows.push(row(book.name(scene), 'Noch keinem Kapitel zugewiesen', []));
    for (const chapter of chapters) rows.push(row(book.name(scene), book.name(chapter), [
      action('Szene öffnen', () => ctl.visit({chapter, scene}))
    ]));
  }
  return rows.length ? rows : [node('p', 'Noch in keiner Szene verwendet.', 'subtle')];
}

function thumbnail(book, id) {
  const item = book.info.assets.find(a => a.id === id);
  const variants = item?.variants.filter(v => v.available) ?? [];
  const variant = variants.find(v => v.language === book.language) ?? variants.find(v => !v.language) ?? variants[0];
  if (!variant) return node('p', 'Kein Bild zugeordnet.', 'subtle');
  const img = node('img', null, 'story-image');
  img.src = new URL(variant.path, publishedRoot(book.info.savedRevision));
  img.alt = 'Zugeordnetes Bild';
  return img;
}

// Rendering only: no mutation of project documents and no network writes.
export function drawLibrary(book, view, wanted, ctl) {
  const config = sections[view];
  const refs = view === 'chapters' ? book.game.chapters : view === 'places' ? book.refs('location') : book.characters();
  const ref = refs.includes(wanted) ? wanted : refs[0];
  $('storySection').textContent = config.title;
  $('storyLead').textContent = config.lead;
  $('newStoryItem').textContent = config.add;
  $('newStoryItem').disabled = view === 'figures' && !book.supports('entity');
  const list = $('storyList'), body = $('storyRecord');
  list.replaceChildren(); body.replaceChildren();
  for (const id of refs) {
    const button = action(book.name(id), () => ctl.select(view, id));
    button.dataset.ref = id;
    button.setAttribute('aria-current', String(id === ref));
    list.append(button);
  }
  if (!ref) {
    body.append(node('h2', view === 'figures' ? 'Noch keine Figurenvorlagen' : 'Noch keine Einträge'));
    body.append(node('p', view === 'figures' ? book.supports('entity')
      ? 'Lege hier eine Figur an. Wenn sie schon in einer Szene steht, wähle sie dort aus und klicke „Als Figur übernehmen“.'
      : 'Das Schema dieses Projekts kennt noch keine Figurenvorlagen. Vorhandene Szenenobjekte bleiben bearbeitbar.'
      : 'Lege den ersten Eintrag oben an.'));
    return null;
  }
  body.append(node('span', {chapters:'Kapitel',places:'Gemeinsame Kulisse',figures:'Gemeinsame Vorlage'}[view], 'eyebrow'));
  body.append(node('h2', book.name(ref)));
  const bar = node('div', null, 'story-buttons');
  body.append(bar);
  if (view === 'chapters') {
    const chapter = book.get(ref);
    bar.append(action('Kapitel bearbeiten', () => ctl.command('chapter', ref)),
      action('Szene hinzufügen', () => ctl.command('addScene', ref), 'primary'));
    body.append(node('h3', 'Szenen dieses Kapitels'));
    for (const scene of chapter.scenes) {
      const start = scene === chapter.entryScene, count = book.chaptersOf(scene).length;
      const buttons = [action('Szene öffnen', () => ctl.visit({chapter: ref, scene}))];
      if (!start) buttons.push(action('Zuordnung lösen', () => ctl.command('detach', ref, scene)));
      const detail = [start ? 'Startszene' : '', book.name(book.get(scene).location), count>1 ? `in ${count} Kapiteln` : ''].filter(Boolean).join(' · ');
      body.append(row(book.name(scene), detail, buttons));
    }
  } else {
    const place = view === 'places', doc = book.get(ref);
    bar.append(action(place ? 'Schauplatz bearbeiten' : 'Vorlage bearbeiten', () => ctl.command(place ? 'place' : 'figure', ref)));
    if (!place) bar.append(action('In Szene platzieren', () => ctl.command('placeFigure', ref), 'primary'));
    body.append(thumbnail(book, place ? doc.background : doc.template.asset));
    const {width, height} = place ? doc : doc.template;
    body.append(node('small', `${width} × ${height} Bildpunkte${place ? ` · ${doc.layers?.length ?? 0} zusätzliche Bildebenen` : ''}`));
    body.append(node('h3', 'Verwendet in'), ...visits(book, place ? book.scenesAt(ref) : book.scenesWith(ref), ctl));
  }
  return ref;
}
