import {t, problem} from '../i18n.js';
import {node, pretty} from '../display.js';
import {savePlace} from './places.js';
import {slug, unique, positive} from './change-set.js';
import {input, select, action, optional, group, mediaChoices, choices} from './form.js';

function layerEditor(parent, book, original) {
  const box = optional(parent, t('places.layers'));
  const list = node('div');
  box.append(list);
  const rows = new Map();
  function add(layer, fresh = false) {
    const row = group(list, pretty(layer.id));
    const image = select(row, 'layerImage', t('labels.image'), mediaChoices(book, book.images()), layer.asset);
    const geometry = node('div', null, 'form-grid');
    row.append(geometry);
    const fields = Object.entries({x: t('places.left'), y: t('places.top'), width: t('common.width'), height: t('common.height'), layer: t('places.order')})
      .map(([k, caption]) => [k, input(geometry, `layer-${k}`, caption, layer[k], {type: 'number'})]);
    // Keep parallax, animation and any other properties from the original layer.
    const anim = select(row, 'layerAnimation', t('places.animation'), [['', t('common.none')], ...choices(book, book.refs('animation'))], layer.animation ?? '');
    rows.set(layer.id, () => {
      const result = {...layer, asset: image.value};
      for (const [k, el] of fields) result[k] = ['width', 'height'].includes(k) ? positive(el.value, k) : Number(el.value);
      if (anim.value) result.animation = anim.value; else delete result.animation;
      return result;
    });
    row.append(action(t('places.removeLayer'), () => {rows.delete(layer.id); row.remove();}));
    if (fresh) image.focus();
  }
  for (const l of original) add(l);
  box.append(action(t('places.addLayer'), () => add({
    id: unique(slug('ebene'), k => rows.has(k)), asset: book.images()[0], x: 0, y: 0, width: 100, height: 100, layer: rows.size
  }, true)));
  return () => [...rows.values()].map(read => read());
}

export function placeForm(parent, book, ref) {
  const place = ref && book.get(ref);
  if (!book.images().length) throw problem('places.requiresImage');
  if (ref) {
    const uses = book.scenesAt(ref);
    parent.append(node('p', uses.length ? t('places.shared',{scenes:uses.map(r => book.name(r)).join(', ')}) : t('story.unused'), 'subtle'));
  }
  const name = input(parent, 'placeName', t('places.name'), ref ? book.name(ref) : '');
  const bg = select(parent, 'background', t('places.background'), mediaChoices(book, book.images()), place?.background);
  const size = node('div', null, 'form-grid');
  parent.append(size);
  const w = input(size, 'width', t('common.width'), place?.width ?? 1100, {type: 'number'});
  const h = input(size, 'height', t('common.height'), place?.height ?? 480, {type: 'number'});
  const layers = book.schema.$defs.location.properties.layers && layerEditor(parent, book, place?.layers ?? []);
  return tx => savePlace(tx, ref, {name: name.value, background: bg.value, width: w.value, height: h.value, layers: layers?.()});
}
