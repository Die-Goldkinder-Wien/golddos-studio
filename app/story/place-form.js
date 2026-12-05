import {t, problem} from '../i18n.js';
import {node} from '../display.js';
import {savePlace} from './places.js';
import {input, select, mediaChoices} from './form.js';

export function placeForm(parent, book, ref) {
  if (!ref && !book.images().length) throw problem('places.requiresImage');
  if (ref) {
    const uses = book.scenesAt(ref);
    parent.append(node('p', uses.length ? t('places.shared',{scenes:uses.map(r => book.name(r)).join(', ')}) : t('story.unused'), 'subtle'));
  }
  const name = input(parent, 'placeName', t('places.name'), ref ? book.name(ref) : '');
  if (ref) return tx => savePlace(tx, ref, {name: name.value});
  const bg = select(parent, 'background', t('places.background'), mediaChoices(book, book.images()));
  const size = node('div', null, 'form-grid');
  parent.append(size);
  const w = input(size, 'width', t('common.width'), 1100, {type: 'number'});
  const h = input(size, 'height', t('common.height'), 480, {type: 'number'});
  return tx => savePlace(tx, null, {name: name.value, background: bg.value, width: w.value, height: h.value});
}
