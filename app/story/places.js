import {t, problem} from '../i18n.js';
import {positive, required} from './change-set.js';

export function savePlace(tx, ref, {name, background, width, height, layers}) {
  required(name, t('places.name'));
  if (!tx.book.images().includes(background)) throw problem('places.chooseBackground');
  ref ??= tx.create('location', name, {});
  const location = tx.update(ref);
  location.background = background;
  location.width = positive(width, t('common.width'));
  location.height = positive(height, t('common.height'));
  if (layers !== undefined) location.layers = layers;
  tx.alias(ref, name);
  return {view: 'places', ref};
}
