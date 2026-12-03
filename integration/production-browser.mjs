import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { createServer } from 'node:http';
import { join, extname } from 'node:path';
import { chromium, firefox, webkit } from 'playwright';
import { conformance } from './fixture.mjs';

// Plain static hosting under a subdirectory. Only the installed production
// runtime and exported content exist here; no Studio API, project or preview.
async function staticSite(t,released) {
  const server = createServer(async (req,res) => {
    try {
      const path = new URL(req.url,'http://static.invalid').pathname.slice('/game/'.length);
      if (!req.url.startsWith('/game/') || path.split('/').some(s=>s.startsWith('.'))) throw Error();
      const file = path.startsWith('content/') ? join(released,path.slice(8)) :
        join(process.env.GOLDDOS_ENGINE,'web',path || 'index.html');
      const type = {'.js':'text/javascript','.json':'application/json','.html':'text/html','.svg':'image/svg+xml','.css':'text/css'}[extname(file)] ?? 'application/octet-stream';
      const bytes = await fs.readFile(file); res.writeHead(200,{'Content-Type':type}); res.end(bytes);
    } catch { res.writeHead(404); res.end(); }
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(() => new Promise(resolve=>{ server.close(resolve); server.closeAllConnections(); }));
  return `http://127.0.0.1:${server.address().port}/game/`;
}

test('Engine 1.1 authoring, shared image replacement, live refresh and standalone production export',async t => {
  const f = await conformance(t,{ adventure:true });
  const browser = await ({ chromium,firefox,webkit }[process.env.PW_BROWSER ?? 'chromium']).launch();
  t.after(()=>browser.close());
  const ctx = await browser.newContext({viewport:{width:1032,height:900},deviceScaleFactor:1});
  const page = await ctx.newPage(), errors=[];
  ctx.on('page',p=>p.on('pageerror',e=>errors.push(e.message))); page.on('pageerror',e=>errors.push(e.message));
  page.setDefaultTimeout(12000);
  const el=id=>page.locator('#'+id), click=id=>el(id).click();
  const select=async file=>{ await el('definitions').selectOption(file); await click('openDefinition'); await el('path').filter({hasText:file}).waitFor(); };
  await page.goto(f.url);
  await select('dialogue.json');
  await el('property').selectOption({label:'/nodes/hello/speaker'});
  assert.deepEqual(await page.getByLabel('Property value').locator('option').allTextContents(),['speaker:guide']);
  await el('property').selectOption({label:'/nodes/hello/text'});
  await page.getByLabel('Property value').fill('line.ask'); await click('applyProperty');
  assert.equal(JSON.parse(await el('editor').inputValue()).nodes.hello.text,'line.ask');
  await click('validate'); await el('validation').filter({hasText:'passed'}).waitFor();
  await click('save'); await el('message').filter({hasText:'Saved to disk'}).waitFor();
  await select('talk.json');
  await el('property').selectOption({label:'/steps/1/params/dialogue'});
  assert.equal(await page.getByLabel('Property value').inputValue(),'dialogue:passage');
  await select('entrance.json');
  assert.equal(await el('scope').inputValue(),'scene:entrance');
  await el('assetSearch').fill('stripe');
  assert.equal(await el('assetList').locator('option').count(),1);
  assert.match(await el('uses').textContent(),/scene:platform/);
  await el('assetName').fill('Scenery stripe'); await el('assetNotes').fill('Not for runtime');
  await el('reviewStatus').selectOption('approved'); await click('saveNotes');
  await el('message').filter({hasText:'Production notes saved'}).waitFor();
  await el('assetSearch').fill('Scenery stripe'); await el('productionFilter').selectOption('approved');
  assert.equal(await el('assetList').inputValue(),'asset:stripe');
  await el('assetSearch').fill(''); await el('productionFilter').selectOption('');
  await el('assetList').selectOption('asset:room');
  const next=ctx.waitForEvent('page'); await click('launch'); const preview=await next;
  await preview.getByRole('heading',{name:'Wartehalle'}).waitFor();
  const before=await el('runningRevision').textContent();
  const svg='<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="500"><rect width="1000" height="500" fill="#ee55dd"/></svg>';
  await el('importFile').setInputFiles({name:'new-room.svg',mimeType:'image/svg+xml',buffer:Buffer.from(svg)});
  await click('replaceAsset'); await el('message').filter({hasText:'Assigned new-room.svg'}).waitFor();
  const saved=await el('savedRevision').textContent(); assert.notEqual(saved,before);
  await click('refreshPreview'); await el('runningRevision').filter({hasText:saved}).waitFor();
  const pixel=p=>p.locator('canvas').evaluate(c=>[...c.getContext('2d').getImageData(10,10,1,1).data]);
  assert.deepEqual(await pixel(preview),[238,85,221,255]);
  await el('exportName').fill('proof'); await click('exportPackage'); await el('exportResult').filter({hasText:saved}).waitFor();
  const dest=join(f.exportDirectory,'proof','content');
  assert.ok(!(await fs.readdir(dest)).includes('.golddos-asset-notes.json'));
  await page.close(); await preview.close(); await f.stop();
  const production=await ctx.newPage(), site=await staticSite(t,dest);
  const [manifest]=await Promise.all([
    production.waitForResponse(`${site}content/manifest.json`,{timeout:12000}),
    production.goto(site)
  ]);
  assert.equal((await manifest.json()).revision,saved);
  await production.getByRole('heading',{name:'Wartehalle'}).waitFor();
  assert.deepEqual(await pixel(production),[238,85,221,255]);
  await production.getByRole('button',{name:'An der Auskunft fragen'}).click();
  await production.getByRole('dialog').getByText('Möchten Sie zum Bahnsteig?').waitFor();
  assert.deepEqual(errors,[]);
});
