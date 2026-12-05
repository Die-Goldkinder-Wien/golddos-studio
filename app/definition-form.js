import {t} from './i18n.js';
import {option, labelOf} from './display.js';
// Schema-derived leaf controls edit the very same JSON draft as the raw editor.
// The Engine validator, not these controls, decides if the resulting document works.
export function editableFields(schema, doc, info) {
  const fields = [];
  function visit(spec, value, keys, parent) {
    if (!spec || fields.length >= 2048) return;
    const key = keys.at(-1), tag = spec.$ref?.split('/').at(-1);
    if (key === 'id' || key === 'kind') return;
    if (tag) spec = schema.$defs[tag];
    if (key === 'params' && parent?.type) {
      const call = info.capabilities.find(c => c.id === parent.type);
      if (call) spec = schema.$defs[call.parameters.$ref.split('/').at(-1)];
    }
    if (!spec || spec.const !== undefined) return;
    if (spec.type === 'array') {
      if (Array.isArray(value)) value.forEach((v,i) => visit(spec.items,v,[...keys,i],value));
    } else if (spec.type === 'object') {
      if (!value || typeof value !== 'object') return;
      for (const k of new Set([...Object.keys(spec.properties ?? {}), ...Object.keys(value)])) {
        visit(spec.properties?.[k] ?? spec.additionalProperties, value[k], [...keys,k],value);
      }
    } else if (spec.enum || ['string','boolean','number','integer'].includes(spec.type)) {
      let choices = spec.enum;
      if (tag === 'ref') {
        const refs = [...info.definitions.map(d => d.ref), ...(info.assets ?? []).map(a => a.id), ...Object.keys(info.requires.capabilities)];
        const prefix = typeof value === 'string' && value.includes(':') ? value.split(':')[0]+':' : '';
        choices = refs.filter(ref => ref.startsWith(prefix));
      }
      fields.push({ keys, value: value ?? spec.default ?? '', spec, choices });
    }
  }
  visit(schema.$defs[doc.kind], doc, []);
  return fields;
}

export function definitionForm(draft, doc, info, schema, onEdit) {
  const $ = id => document.getElementById(id);
  const fields = editableFields(schema,doc,info);
  const picker = $('property'), host = $('propertyInput');
  const previous = picker.value;
  picker.replaceChildren(...fields.map(f => new Option('/'+f.keys.join('/'), JSON.stringify(f.keys))));
  if ([...picker.options].some(o => o.value === previous)) picker.value = previous;
  function setup() {
    host.replaceChildren();
    const f = fields[picker.selectedIndex];
    if (!f) return;
    const input = document.createElement(f.choices || f.spec.type === 'boolean' ? 'select' : 'input');
    input.setAttribute('aria-label',t('files.value'));
    input.setAttribute('data-t-aria-label','files.value');
    if (input.tagName === 'SELECT') {
      for (const v of f.choices ?? ['true','false']) {
        const caption = f.spec.type === 'boolean' ? ()=>t(`files.${v}`)
          : f.spec.enum ? ()=>labelOf(v) : String(v);
        input.add(option(caption,String(v)));
      }
    } else if (['integer','number'].includes(f.spec.type)) {
      input.type = 'number'; input.step = f.spec.type === 'integer' ? '1' : 'any'; input.required = true;
      if (f.spec.minimum !== undefined) input.min = f.spec.minimum;
      if (f.spec.maximum !== undefined) input.max = f.spec.maximum;
    }
    input.value = String(f.value);
    host.append(input);
    $('applyProperty').onclick = () => {
      if (!input.reportValidity() || (input.tagName === 'SELECT' && input.selectedIndex < 0)) return;
      const target = f.keys.slice(0,-1).reduce((v,k) => v[k],doc);
      target[f.keys.at(-1)] = input.type === 'number' ? input.valueAsNumber : f.spec.type === 'boolean' ? input.value === 'true' : input.value;
      onEdit(JSON.stringify(doc,null,2)+(draft.text.endsWith('\n') ? '\n' : ''));
    };
  }
  picker.onchange = setup; setup();
}
