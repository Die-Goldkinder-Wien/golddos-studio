import {t, problem} from '../i18n.js';
import {positive, required} from './change-set.js';

export function savePlace(tx, ref, {name, background, width, height}) {
  required(name, t('places.name'));
  if (!ref) {
    if (!tx.book.images().includes(background)) throw problem('places.chooseBackground');
    ref = tx.create('location', name, {background,
      width: positive(width, t('common.width')), height: positive(height, t('common.height'))});
  }
  tx.alias(ref, name);
  return {view: 'places', ref};
}
