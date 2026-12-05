import { definitionForm } from './definition-form.js';
import {labelOf,pretty} from './display.js';
const $ = id => document.getElementById(id);
function options(select, choices) {
  const previous = select.value;
  select.replaceChildren(...choices.map(([value, name]) => new Option(name, value)));
  if ([...select.options].some(o => o.value === previous)) select.value = previous;
}
export function diagnosticText(d) {
  return `${d.code}${d.file ? ` · ${d.file}` : ''}${d.pointer ? `#${d.pointer}` : ''}: ${d.message}`;
}
export function showReport(report, source = 'Gespeichertes Projekt') {
  const draw=()=>{
    const q=$('diagnosticSearch').value.toLowerCase(), sev=$('severity').value;
    const rows=report?.diagnostics.filter(d=>(!sev||d.severity===sev) && `${diagnosticText(d)} ${d.category} ${d.ref} ${d.language??''}`.toLowerCase().includes(q))??[];
    $('validation').replaceChildren();
    if (!report)return;
    $('validation').append(`${source} · ${labelOf(report.profile??'development')}: ${labelOf(report.status)} · ${rows.length} Meldungen\n`);
    for(const d of rows){
      const b=document.createElement(d.file?'button':'span');b.textContent=`${d.language??''} ${diagnosticText(d)}`;
      if(d.file)b.onclick=()=>window.dispatchEvent(new CustomEvent('studio-diagnostic',{detail:d}));
      $('validation').append(b,'\n');
    }
  };
  $('diagnosticSearch').oninput=$('severity').oninput=draw;
  $('reportJSON').onclick=async()=>{if(report)(await import('./production.js')).download('validation.json',report);};
  draw();
}
export class Authoring {
  async selectProject(info) {
    this.info = info;
    this.formDraft = this.last = undefined;
    const enabled = info.mode === 'project';
    $('authoring').hidden = $('preview').hidden = !enabled;
    $('contract').textContent = enabled
      ? `${info.packageId ?? 'Projekt'} · Schema ${info.requiredSchema ?? '?'} · Engine API ${info.engineApi ? `${info.engineApi.major}.${info.engineApi.minor}` : 'nicht geprüft'}`
      : info.mode === 'missing-engine' ? 'Projekt schreibgeschützt: Bitte den Engine-Pfad einrichten.'
      : info.mode === 'directory' ? 'Dateiordner ohne Spielmanifest.' : 'Keine Engine ausgewählt.';
    $('savedRevision').textContent = info.savedRevision ?? 'nicht verfügbar';
    if (!enabled) return;
    const capabilities = Object.entries(info.requires?.capabilities ?? {}).map(([id, v]) => `${id} v${v}`).join(', ');
    $('capabilities').textContent = capabilities;
    options($('definitions'), [...info.definitions.map(d => [d.file, `${d.ref} — ${d.file}`]), ...(info.related ?? []).map(f => [f, f])]);
    const jump=ref=>{
      const b=document.createElement('button');b.textContent=ref;b.onclick=()=>{
        $('definitions').value=info.candidate.manifest.definitions[ref];$('openDefinition').click();
      };return b;
    };
    $('chapterTree').replaceChildren(...(info.navigation??[]).map(({chapter,scenes})=>{
      const branch=document.createElement('details'),head=document.createElement('summary');head.textContent=chapter;
      branch.append(head,jump(chapter));
      for(const {scene,location,entities} of scenes){const row=document.createElement('div');row.append(jump(scene),jump(location),...entities.map(jump));branch.append(row);}
      return branch;
    }));
    options($('profile'), info.contexts.map(c => [JSON.stringify(c), `${c.chapter} / ${c.scene} (${c.profile})`]));
    options($('validationScope'),[['','Gesamtes Projekt'],...info.definitions.filter(d=>/^(chapter|scene):/.test(d.ref)).map(d=>[d.ref,d.ref])]);
    showReport(info.report);
    this.parse ??= (await import('./web/engine/json.js')).parseDocument;
    if (info.savedRevision && this.schemaVersion !== info.schemaSet) {
      this.schema = await (await fetch(`./web/contracts/${info.schemaSet}/schema.json`)).json();
      this.schemaVersion = info.schemaSet;
    }
    if(this.schema&&this.schemaVersion===info.schemaSet)info.runtimeStatuses=this.schema.$defs.assets?.additionalProperties?.properties?.production?.properties?.status?.enum??[];
    info.characterTemplates=!!info.savedRevision && !!this.schema?.$defs.entity;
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
    $('locationRef').textContent = `Schauplatz: ${pretty(scene.location)}`;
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
