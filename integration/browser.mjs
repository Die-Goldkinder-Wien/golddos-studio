import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium, firefox, webkit } from 'playwright';
import { conformance } from './fixture.mjs';

test('Studio edits the conformance project and receives real Engine acknowledgements in a separate tab', async t => {
  // Set the same options as the CLI to exercise a real, non-secure LAN origin.
  const { root, url } = await conformance(t, { network: { host: process.env.GOLDDOS_HOST, port: process.env.GOLDDOS_PORT } });
  const browser = await ({ chromium, firefox, webkit }[process.env.PW_BROWSER ?? 'chromium']).launch();
  t.after(() => browser.close());
  const ctx = await browser.newContext({ viewport: { width: 1032, height: 900 }, deviceScaleFactor: 1 });
  const page = await ctx.newPage(), errors = [];
  page.setDefaultTimeout(12000);
  ctx.on('page', p => p.on('pageerror', e => errors.push(e.message)));
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(url);
  const el = id => page.locator(`#${id}`);
  const click = id => el(id).click();
  const waitText = (id, text) => page.waitForFunction(([id,text]) => document.getElementById(id).textContent.includes(text), [id,text]);
  const select = async path => {
    await el('definitions').selectOption(path);
    await click('openDefinition');
    await waitText('path', path);
  };
  const save = async () => {
    const old = await el('savedRevision').textContent();
    await click('save');
    await page.waitForFunction(old => document.querySelector('#savedRevision').textContent !== old, old);
    return el('savedRevision').textContent();
  };
  const move = async x => {
    await page.getByLabel('X', { exact: true }).fill(String(x));
    await click('apply');
    await waitText('state', 'Unsaved');
    await click('validate'); await waitText('validation', 'passed');
  };
  const open = async () => {
    const next = ctx.waitForEvent('page');
    await click('launch');
    return next;
  };
  const scene = 'scenes/a.json', sceneFile = join(root, scene);
  const source = await readFile(sceneFile, 'utf8');
  await select(scene); await move(320);
  assert.equal(await readFile(sceneFile, 'utf8'), source);
  const r1 = await save();
  assert.equal(JSON.parse(await readFile(sceneFile, 'utf8')).objects[0].id, 'switch');
  const preview = await open();
  await preview.getByRole('heading', { name: 'Raum A' }).waitFor();
  await waitText('runningRevision', r1);
  assert.equal(new URL(preview.url()).origin, new URL(url).origin);
  assert.equal(await preview.evaluate(() => sessionStorage.getItem('workspace-access')), null);
  // Canvas 1000×500, matching the reference art. Read an interior switch pixel.
  const pixel = x => preview.locator('canvas').evaluate((c, x) => [...c.getContext('2d').getImageData(x, 250, 1, 1).data], x);
  const gold = [243,188,97,255];
  assert.deepEqual(await pixel(320), gold);
  assert.notDeepEqual(await pixel(600), gold);
  await move(490); const r2 = await save();
  await click('refreshPreview'); await waitText('previewDiagnostic', 'RESET_REQUIRED');
  assert.equal(await el('runningRevision').textContent(), r1);
  assert.deepEqual(await pixel(320), gold);
  await click('resetPreview'); await waitText('runningRevision', r2);
  assert.deepEqual(await pixel(490), gold);

  await select('locales/de.json');
  await el('editor').fill((await el('editor').inputValue()).replace('Schalter betätigen', 'Studio switch'));
  const r3 = await save();
  // Reject during real image decode, after contract preflight succeeded.
  const image = `**/published/${r3}/assets/switch.svg`;
  await preview.route(image, r => r.fulfill({ contentType: 'image/svg+xml', body: 'Unreadable artwork' }));
  await click('refreshPreview'); await waitText('previewDiagnostic', 'ASSET.INVALID');
  assert.equal(await el('runningRevision').textContent(), r2);
  await preview.unroute(image);
  await click('refreshPreview'); await waitText('runningRevision', r3);
  await preview.getByRole('button', { name: 'Studio switch' }).waitFor();
  await el('profile').selectOption({ label: 'chapter:one / scene:b (profile:at-b)' });
  await click('enter'); await preview.getByRole('heading', { name: 'Raum B' }).waitFor();
  await preview.close(); await click('statusPreview'); await waitText('previewState', 'disconnected');
  assert.equal(await el('runningLabel').textContent(), 'last confirmed revision');
  const reopened = await open();
  await reopened.getByRole('heading', { name: 'Raum B' }).waitFor();
  await waitText('runningRevision', r3);
  assert.equal(JSON.parse(await readFile(sceneFile, 'utf8')).objects[0].x, 490);
  assert.deepEqual(errors, []);
});

test('unavailable preview, invalid draft and conflicting external edit leave the file recoverable', async t => {
  const { root, url } = await conformance(t);
  const browser = await ({ chromium, firefox, webkit }[process.env.PW_BROWSER ?? 'chromium']).launch();
  t.after(() => browser.close());
  const ctx = await browser.newContext(), page = await ctx.newPage();
  page.setDefaultTimeout(12000);
  await ctx.route('**/dev/', route => route.fulfill({ status: 503, body: 'Preview offline' }));
  await page.goto(url);
  await page.locator('#launch').click();
  await page.getByText('disconnected', { exact: true }).waitFor();
  await page.locator('#definitions').selectOption('scenes/b.json');
  await page.locator('#openDefinition').click();
  const file = join(root, 'scenes/b.json'), original = await readFile(file, 'utf8');
  const editor = page.locator('#editor');
  await editor.fill('{');
  await page.locator('#validate').click();
  await page.locator('#validation').filter({ hasText: 'LOAD.INVALID · scenes/b.json' }).waitFor();
  await page.locator('#save').click();
  await page.locator('#message').filter({ hasText: 'VALIDATION_FAILED' }).waitFor();
  assert.equal(await readFile(file, 'utf8'), original);
  const draft = original.replace('"x": 170','"x": 175');
  await editor.fill(draft);
  await writeFile(file, original + '\n');
  await page.locator('#save').click();
  await page.locator('#message').filter({ hasText: 'CONFLICT' }).waitFor();
  assert.equal(await editor.inputValue(), draft);
  await page.locator('#accept').click();
  assert.equal(await readFile(file, 'utf8'), original + '\n');
  await page.locator('#save').click();
  await page.getByText('Saved to disk.', { exact: true }).waitFor();
  assert.equal(await readFile(file, 'utf8'), draft);
});
