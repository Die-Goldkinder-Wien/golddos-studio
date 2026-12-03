import { definitionForm } from './definition-form.js';
const $ = id => document.getElementById(id);
function options(select, choices) {
  const previous = select.value;
  select.replaceChildren(...choices.map(([value, name]) => new Option(name, value)));
  if ([...select.options].some(o => o.value === previous)) select.value = previous;
}
export function diagnosticText(d) {
  return `${d.code}${d.file ? ` · ${d.file}` : ''}${d.pointer ? `#${d.pointer}` : ''}: ${d.message}`;
}
export function showReport(report, source = 'Saved package') {
  $('validation').textContent = report ? [`${source} · ${report.profile ?? 'development'}: ${report.status}`,
    ...report.diagnostics.map(diagnosticText)].join('\n') : '';
}
export class Authoring {
  async selectProject(info) {
    this.info = info;
    this.formDraft = this.last = undefined;
    const enabled = info.mode === 'project';
    $('authoring').hidden = $('preview').hidden = !enabled;
    $('contract').textContent = enabled
      ? `${info.packageId ?? 'Content project'} · required schema ${info.requiredSchema ?? '?'} · installed ${info.schemaSet} · Engine API ${info.engineApi.major}.${info.engineApi.minor}`
      : info.mode === 'missing-engine' ? 'Content manifest found · open read-only until GOLDDOS_ENGINE is configured'
      : info.mode === 'directory' ? 'Ordinary directory · no runtime manifest' : 'Workspace only · no Engine release selected';
    $('savedRevision').textContent = info.savedRevision ?? 'unavailable';
    if (!enabled) return;
    const capabilities = Object.entries(info.requires?.capabilities ?? {}).map(([id, v]) => `${id} v${v}`).join(', ');
    $('capabilities').textContent = capabilities;
    options($('definitions'), [...info.definitions.map(d => [d.file, `${d.ref} — ${d.file}`]), ...(info.related ?? []).map(f => [f, f])]);
    options($('profile'), info.contexts.map(c => [JSON.stringify(c), `${c.chapter} / ${c.scene} (${c.profile})`]));
    showReport(info.report);
    this.parse ??= (await import('/web/engine/json.js')).parseDocument;
    if (info.savedRevision && this.schemaVersion !== info.schemaSet) {
      this.schema = await (await fetch(`/web/contracts/${info.schemaSet}/schema.json`)).json();
      this.schemaVersion = info.schemaSet;
    }
  }
  form(draft, busy, onEdit) {
    const section = $('coordinates');
    const info = this.info;
    const generic = $('generalFields');
    generic.disabled = busy || !!info?.readOnly;
    if (this.schema && this.parse && !info?.readOnly && draft && info.definitions?.some(d => d.file === draft.base.path)) {
      if (this.formDraft !== draft.text || this.formPath !== draft.base.path || generic.hidden) {
        try {
          definitionForm(draft,this.parse(draft.text,{file:draft.base.path}),info,this.schema,onEdit);
          generic.hidden = false;
        } catch { generic.hidden = true; }
        this.formDraft = draft.text; this.formPath = draft.base.path;
      }
    } else generic.hidden = true;
    section.disabled = busy || !!info?.readOnly;
    if (!draft || !this.parse || !info?.definitions?.some(d => d.file === draft.base.path && d.ref.startsWith('scene:'))) {
      section.hidden = true; return;
    }
    if (this.last === draft.text && this.lastPath === draft.base.path && !section.hidden) return;
    this.last = draft.text; this.lastPath = draft.base.path;
    let scene;
    try { scene = this.parse(draft.text, { file: draft.base.path }); }
    catch { section.hidden = true; return; }
    if (!Array.isArray(scene?.objects) || !scene.objects.length || !scene.objects.every(o => o && typeof o.id === 'string')) {
      section.hidden = true; return;
    }
    section.hidden = false;
    $('locationRef').textContent = `Reusable location: ${scene.location}`;
    options($('instance'), scene.objects.map((o, i) => [String(i), o.id]));
    const fields = info.spatialFields;
    const refresh = () => {
      $('fields').replaceChildren(...fields.map(key => {
        const label = document.createElement('label'), input = document.createElement('input');
        label.textContent = key.toUpperCase(); input.type = 'number'; input.step = 'any';
        input.name = key; input.required = true; input.value = scene.objects[Number($('instance').value)][key] ?? '';
        label.append(input); return label;
      }));
    };
    $('instance').onchange = refresh;
    refresh();
    $('apply').onclick = () => {
      const inputs = [...$('fields').querySelectorAll('input')];
      if (!inputs.every(input => input.reportValidity() && Number.isFinite(input.valueAsNumber))) return;
      const object = scene.objects[Number($('instance').value)];
      for (const input of inputs) object[input.name] = input.valueAsNumber;
      onEdit(JSON.stringify(scene, null, 2) + (draft.text.endsWith('\n') ? '\n' : ''));
    };
  }
}
