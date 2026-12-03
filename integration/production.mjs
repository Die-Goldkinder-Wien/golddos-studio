import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import sharp from 'sharp';
import { conformance } from './fixture.mjs';
const art = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32"><rect width="32" height="32" fill="#ee55dd"/></svg>');
const get = async f => (await f.api('project')).data;
const expedition = (f,revision,name) => f.api('export','',{ revision,name },'POST');

test('versioned schema references deduplicate shared layer art and list exact uses in both scenes',async t => {
  const f = await conformance(t,{ adventure:true }), p = await get(f);
  assert.equal(p.schemaSet,'1.1.0'); assert.equal(p.engineApi.minor,1);
  assert.ok(p.capabilities.find(c => c.id === 'core:dialogue'));
  const stripe = p.assets.filter(a => a.id === 'asset:stripe');
  assert.equal(stripe.length,1); assert.equal(stripe[0].requirement,'required');
  assert.deepEqual(stripe[0].uses.map(u=>u.pointer),['/layers/0/asset','/layers/1/asset']);
  assert.deepEqual(stripe[0].uses[0].scenes,['scene:entrance','scene:platform']);
  assert.deepEqual(stripe[0].uses[0].chapters,['chapter:passage']);
  await fs.unlink(join(f.root,'assets/stripe.svg'));
  const missing = await get(f), row = missing.assets.find(a=>a.id==='asset:stripe');
  assert.equal(row.availability,'placeholder'); assert.equal(row.variants[0].available,false);
  assert.equal((await expedition(f,missing.savedRevision,'not-ready')).status,422);
  const replaced = await f.upload(row.id,0,missing.savedRevision,art);
  assert.equal(replaced.status,200,JSON.stringify(replaced.data));
  assert.equal(replaced.data.assets.find(a=>a.id===row.id).availability,'available');
  assert.equal((await expedition(f,replaced.data.savedRevision,'ready')).status,200);
});

test('manual replacement is copy-on-write, conflicts/failures preserve registry, editorial metadata is excluded',async t => {
  const f = await conformance(t), p = await get(f), id = 'asset:switch';
  const file = join(f.root,p.registryFile), original = await fs.readFile(file,'utf8');
  const bad = await f.upload(id,0,p.savedRevision,Buffer.from('not artwork'));
  assert.equal(bad.data.error.code,'IMAGE_INVALID'); assert.equal(await fs.readFile(file,'utf8'),original);
  await fs.appendFile(join(f.root,'assets/switch.svg'),'\n');
  assert.equal((await f.upload(id,0,p.savedRevision,art)).status,409);
  const again = await get(f);
  const rename = fs.rename;
  const stub = t.mock.method(fs,'rename',async (...args) => {
    if (args[1].endsWith('/registry.json')) throw Object.assign(Error(),{code:'ENOSPC'});
    return rename(...args);
  });
  assert.equal((await f.upload(id,0,again.savedRevision,art)).status,507);
  assert.equal(await fs.readFile(file,'utf8'),original);
  stub.mock.restore();
  const saved = await f.upload(id,0,again.savedRevision,art);
  assert.equal(saved.status,200,JSON.stringify(saved.data));
  assert.deepEqual(Object.keys(JSON.parse(await fs.readFile(file,'utf8'))),Object.keys(JSON.parse(original)));
  assert.equal(await (await f.resource(saved.data.savedRevision,saved.data.assets.find(a=>a.id===id).variants[0].path)).text(), art.toString());
  const value = {name:'Control',notes:'review privately',status:'ready for review'};
  assert.equal((await f.api('asset-notes','',{id,value,revision:null,projectRevision:saved.data.savedRevision})).status,200);
  assert.equal((await f.api('asset-notes','',{id,value,revision:null,projectRevision:saved.data.savedRevision})).status,409);
  assert.equal((await get(f)).savedRevision,saved.data.savedRevision);
  const result = await expedition(f,p.savedRevision,'older');
  assert.equal(result.status,200);
  assert.equal(await fs.readFile(join(result.data.destination,p.registryFile),'utf8'),original);
  assert.ok(!(await fs.readdir(result.data.destination)).some(n=>n.includes('notes')));
  assert.equal((await expedition(f,p.savedRevision,'older')).status,409);
});

test('repair a referenced but unregistered image without changing either scene',async t => {
  const f = await conformance(t);
  const source = join(f.root,'assets/registry.json'), registry = JSON.parse(await fs.readFile(source));
  delete registry['asset:room']; await fs.writeFile(source,JSON.stringify(registry));
  const failed = await get(f);
  assert.equal(failed.report.diagnostics[0].code,'REF.MISSING');
  assert.equal(failed.savedRevision,null);
  const missing = failed.assets.find(a=>a.id==='asset:room');
  assert.equal(missing.unregistered,true); assert.equal(missing.availability,'missing');
  assert.deepEqual(missing.uses[0].scenes,['scene:a','scene:b']);
  const fixed = await f.upload(missing.id,0,failed.inventoryRevision,art);
  assert.equal(fixed.status,200);
  assert.equal(fixed.data.report.status,'passed');
});

test('exclusive destination and scoped source operations preserve unrelated files',async t => {
  const f = await conformance(t,{ exportToSource:true }), p = await get(f);
  assert.equal((await expedition(f,p.savedRevision,'forbidden')).data.error.code,'EXPORT_SOURCE');
  assert.equal((await expedition(f,p.savedRevision,'../other')).data.error.code,'EXPORT_DESTINATION');
  const name = 'art-'+createHash('sha256').update(art).digest('hex')+'.svg';
  const src = join(f.root,'assets',name);
  await fs.writeFile(src,'unrelated');
  assert.equal((await f.upload('asset:room',0,p.savedRevision,art)).status,409);
  assert.equal(await fs.readFile(src,'utf8'),'unrelated');
});

test('large genuine binary artwork crosses the previous package and retention limits without duplicating media per revision',async t => {
  const f = await conformance(t), p = await get(f);
  const pixels = Buffer.alloc(3600*3250*3);
  // Lossless uncompressed still, >32 MiB. Four distinct saved revisions reference it.
  const artwork = await sharp(pixels,{raw:{width:3600,height:3250,channels:3}}).png({compressionLevel:0}).toBuffer();
  assert.ok(artwork.length > 32*1024**2);
  const s = await f.upload('asset:room',0,p.savedRevision,artwork);
  assert.equal(s.status,200,JSON.stringify(s.data));
  const path = s.data.assets.find(a=>a.id==='asset:room').variants[0].path;
  let latest = s.data.savedRevision;
  for (let i=0;i<4;i++) {
    const file = 'locales/de.json', {data:base} = await f.api('document',file);
    const d = JSON.parse(base.text); d['scene.a'] = `Version ${i}`;
    const saved = await f.api('document',file,{text:JSON.stringify(d),revision:base.revision});
    assert.equal(saved.status,200); latest=saved.data.project.savedRevision;
  }
  assert.notEqual(latest,s.data.savedRevision);
  for (const id of [latest,s.data.savedRevision]) {
    const res = await f.resource(id,path);
    const hash = createHash('sha256');
    for await (const chunk of res.body) hash.update(chunk);
    assert.equal(hash.digest('hex'),createHash('sha256').update(artwork).digest('hex'));
  }
});
