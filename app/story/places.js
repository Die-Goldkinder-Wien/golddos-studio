import {positive, required} from './change-set.js';

export function savePlace(tx, ref, {name, background, width, height, layers}) {
  required(name, 'Name des Schauplatzes');
  if (!tx.book.images().includes(background)) throw Error('Wähle ein registriertes Hintergrundbild.');
  ref ??= tx.create('location', name, {});
  const location = tx.update(ref);
  location.background = background;
  location.width = positive(width, 'Breite');
  location.height = positive(height, 'Höhe');
  if (layers !== undefined) location.layers = layers;
  tx.alias(ref, name);
  return {view: 'places', ref};
}
