const $ = id => document.getElementById(id);
const statuses = ['unreviewed','in production','ready for review','approved'];
function options(id, values) {
  const node = $(id), previous = node.value;
  node.replaceChildren(...values.map(([value,label]) => new Option(label,value)));
  if (values.some(([v]) => v === previous)) node.value = previous;
}
export class Production {
  constructor({ api, token, run, changed, draft }) {
    this.api = api;
    this.draft = draft;
    options('reviewStatus',statuses.map(s=>[s,s]));
    options('productionFilter',[['','Any review status'],...statuses.map(s=>[s,s])]);
    for (const id of ['scope','assetSearch','assetType','requirement','availability','productionFilter']) $(id).oninput = () => this.list();
    $('assetList').onchange = () => this.detail();
    $('variant').onchange = () => this.image();
    $('saveNotes').onclick = () => run(async () => {
      const id = $('assetList').value, value = { name:$('assetName').value, notes:$('assetNotes').value, status:$('reviewStatus').value };
      this.metadata = await api('asset-notes','',{ id,value,revision:this.metadata.revision,projectRevision:this.info.savedRevision });
      this.list(); $('message').textContent = 'Production notes saved.';
    });
    $('replaceAsset').onclick = () => run(async () => {
      const file = $('importFile').files[0], row = this.current();
      if (!file || !row) throw Error('Select an asset and a local image first.');
      if (this.draft()?.dirty && this.draft().base.path === this.info.registryFile) throw Error('Resolve the registry draft before importing.');
      const index = Number($('variant').value);
      const params = new URLSearchParams({ id:row.id, index, revision:this.info.inventoryRevision,
        language:$('variantLanguage').value });
      const res = await fetch('/api/asset-file?'+params, { method:'PUT', headers:{ authorization:token,'Content-Type':'application/octet-stream' }, body:file });
      const result = await res.json();
      if (!res.ok) throw Object.assign(new Error(result.error.message),result.error);
      await changed(result);
      $('message').textContent = `Assigned ${file.name} to ${row.id}.`;
    });
    $('exportPackage').onclick = () => run(async () => {
      const result = await api('export','',{ revision:this.info.savedRevision, name:$('exportName').value },'POST');
      $('exportResult').textContent = `${result.files} verified files → ${result.destination} · ${result.revision}`;
    });
  }
  async load(info) {
    this.info = info;
    $('production').hidden = !info.inventoryRevision;
    if (!info.inventoryRevision) return;
    let notesProblem = '';
    try { this.metadata = await this.api('asset-notes'); }
    catch (e) { notesProblem = e.message; this.metadata = { data:{},revision:null }; }
    $('notesProblem').textContent = notesProblem;
    options('scope',[['','Whole project'],...info.definitions.filter(d => /^(chapter|scene):/.test(d.ref)).map(d => [d.ref,d.ref])]);
    options('assetType',[['','Any type'],...Array.from(new Set(info.assets.map(r => r.type)),v=>[v,v])]);
    $('exportParent').textContent = info.exportDirectory ?? 'Set GOLDDOS_EXPORT_DIR when starting Studio.';
    $('exportPackage').disabled = !info.exportDirectory || !info.savedRevision;
    $('saveNotes').disabled = !info.savedRevision || !!notesProblem;
    this.list();
  }
  follow(path) {
    if (!this.info?.assets || !this.metadata) return;
    const ref = this.info?.definitions?.find(d => d.file === path)?.ref;
    if (ref && /^(scene|chapter):/.test(ref)) { $('scope').value = ref; this.list(); }
  }
  current() { return this.info.assets.find(a => a.id === $('assetList').value); }
  status(row) {
    const meta = this.metadata.data[row.id];
    return meta?.assignmentRevision === row.assignmentRevision ? meta.status : 'unreviewed';
  }
  list() {
    const scope = $('scope').value, q = $('assetSearch').value.toLowerCase();
    const rows = this.info.assets.filter(a => {
      const meta = this.metadata.data[a.id] ?? {};
      return (!scope || a.uses.some(u => u.scenes.includes(scope) || u.chapters.includes(scope))) &&
        `${a.id} ${meta.name ?? ''}`.toLowerCase().includes(q) &&
        (!$('assetType').value || a.type === $('assetType').value) &&
        (!$('requirement').value || a.requirement === $('requirement').value) &&
        (!$('productionFilter').value || $('productionFilter').value === this.status(a)) &&
        (!$('availability').value || a.availability === $('availability').value ||
          ($('availability').value === 'missing' && (!a.variants.length || a.variants.some(v => !v.available))));
    });
    options('assetList',rows.map(a => [a.id,`${a.id} · ${a.availability} · ${a.requirement}`]));
    $('assetCount').textContent = `${rows.length} distinct assets`;
    this.detail();
  }
  detail() {
    const row = this.current(); $('assetDetail').hidden = !row;
    if (!row) return;
    const meta = this.metadata.data[row.id] ?? {};
    $('assetName').value = meta.name ?? ''; $('assetNotes').value = meta.notes ?? ''; $('reviewStatus').value = this.status(row);
    $('uses').textContent = row.uses.map(u => `${u.file}#${u.pointer} · ${u.scenes.join(', ')} · ${u.chapters.join(', ')}`).join('\n') || 'No registered uses.';
    options('variant',[...row.variants.map((v,i) => [String(i),`${v.path} (${v.language ?? 'neutral'}, ${v.available ? v.bytes+' bytes' : 'missing'})`]),
      [String(row.variants.length),'Add variant']]);
    $('importFile').value = ''; this.image();
  }
  image() {
    const row = this.current(), v = row?.variants[Number($('variant').value)];
    $('variantLanguage').disabled = !!v; $('variantLanguage').value = v?.language ?? '';
    const img = $('assetImage');
    if (v?.available && this.info.savedRevision) { img.src = `/dev/published/${this.info.savedRevision}/${v.path}`; img.hidden = false; }
    else { img.removeAttribute('src'); img.hidden = true; $('imageInfo').textContent = 'No file assigned for inspection.'; }
    img.onload = () => { $('imageInfo').textContent = `${img.naturalWidth} × ${img.naturalHeight}`; };
    img.onerror = () => { $('imageInfo').textContent = 'This browser could not decode the assigned image.'; };
  }
}
