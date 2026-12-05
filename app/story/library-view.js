import {t} from '../i18n.js';
import {$, node} from '../display.js';
import {publishedRoot} from '../workflow.js';
import {action} from './form.js';

export const sections = {
  chapters: {title: 'story.chapters', add: 'story.addChapter', lead: 'story.chaptersIntro'},
  places: {title: 'story.places', add: 'story.addPlace', lead: 'story.placesIntro'},
  figures: {title: 'story.figures', add: 'story.addFigure', lead: 'story.figuresIntro'}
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
    if (!chapters.length) rows.push(row(book.name(scene), t('story.noChapter'), []));
    for (const chapter of chapters) rows.push(row(book.name(scene), book.name(chapter), [
      action(t('story.openScene'), () => ctl.visit({chapter, scene}))
    ]));
  }
  return rows.length ? rows : [node('p', t('story.unused'), 'subtle')];
}

function thumbnail(book, id) {
  const item = book.info.assets.find(a => a.id === id);
  const variants = item?.variants.filter(v => v.available) ?? [];
  const variant = variants.find(v => v.language === book.language) ?? variants.find(v => !v.language) ?? variants[0];
  if (!variant) return node('p', t('story.noImage'), 'subtle');
  const img = node('img', null, 'story-image');
  img.src = new URL(variant.path, publishedRoot(book.info.savedRevision));
  img.alt = t('story.assignedImage');
  return img;
}

// Rendering only: no mutation of project documents and no network writes.
export function drawLibrary(book, view, wanted, ctl) {
  const config = sections[view];
  const refs = view === 'chapters' ? book.game.chapters : view === 'places' ? book.refs('location') : book.characters();
  const ref = refs.includes(wanted) ? wanted : refs[0];
  $('storySection').textContent = t(config.title);
  $('storyLead').textContent = t(config.lead);
  $('newStoryItem').textContent = t(config.add);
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
    body.append(node('h2', view === 'figures' ? t('story.emptyFigures') : t('story.empty')));
    body.append(node('p', view === 'figures' ? book.supports('entity')
      ? t('story.firstFigure')
      : t('story.olderSchema')
      : t('story.firstEntry')));
    return null;
  }
  body.append(node('span', {chapters:t('story.chapter'),places:t('story.sharedLocation'),figures:t('story.sharedTemplate')}[view], 'eyebrow'));
  body.append(node('h2', book.name(ref)));
  const bar = node('div', null, 'story-buttons');
  body.append(bar);
  if (view === 'chapters') {
    const chapter = book.get(ref);
    bar.append(action(t('story.editChapter'), () => ctl.command('chapter', ref)),
      action(t('story.addScene'), () => ctl.command('addScene', ref), 'primary'));
    body.append(node('h3', t('story.chapterScenes')));
    for (const scene of chapter.scenes) {
      const start = scene === chapter.entryScene, count = book.chaptersOf(scene).length;
      const buttons = [action(t('story.openScene'), () => ctl.visit({chapter: ref, scene}))];
      if (!start) buttons.push(action(t('story.detach'), () => ctl.command('detach', ref, scene)));
      const detail = [start ? t('story.entryScene') : '', book.name(book.get(scene).location), count>1 ? t('story.useCount',{count}) : ''].filter(Boolean).join(' · ');
      body.append(row(book.name(scene), detail, buttons));
    }
  } else {
    const place = view === 'places', doc = book.get(ref);
    bar.append(action(place ? t('story.editPlace') : t('story.editTemplate'), () => ctl.command(place ? 'place' : 'figure', ref)));
    if (!place) bar.append(action(t('story.placeInScene'), () => ctl.command('placeFigure', ref), 'primary'));
    body.append(thumbnail(book, place ? doc.background : doc.template.asset));
    const {width, height} = place ? doc : doc.template;
    const size = t('story.dimensions',{width,height});
    body.append(node('small', place ? `${size} · ${t('story.layerCount',{count:doc.layers?.length ?? 0})}` : size));
    body.append(node('h3', t('story.usedIn')), ...visits(book, place ? book.scenesAt(ref) : book.scenesWith(ref), ctl));
  }
  return ref;
}
