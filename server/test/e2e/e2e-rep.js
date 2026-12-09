'use strict';
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core'); const assert = require('assert'); const fs = require('fs'); const path = require('path'); const H = require('./harness');
const EDGE = (process.env.BROWSER_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe');
const results = []; let page, env, ctx;
async function step(name, fn) { try { await fn(); results.push(['PASS', name]); console.log('PASS ' + name); } catch (e) { results.push(['FAIL', name + ' :: ' + String(e.message).split('\n')[0]]); console.log('FAIL ' + name + ' :: ' + String(e.message).split('\n').slice(0, 3).join(' | ')); } }
const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6300010000000500010d0a2db40000000049454e44ae426082', 'hex');
const PDF = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF');
const nav = async (v) => { await page.click(`.dash-side [data-view="${v}"]`); await page.waitForTimeout(600); };
(async () => {
  env = await H.start(); const browser = await chromium.launch({ executablePath: EDGE, headless: true });
  ctx = await browser.newContext({ viewport: { width: 1300, height: 1000 } }); await ctx.route((u) => !u.href.startsWith(env.base), (r) => r.abort());
  const tmpf = (n, b) => { const p = path.join(env.tmp, n); fs.writeFileSync(p, b); return p; }; const photo = tmpf('rep-photo.png', PNG); const pdf = tmpf('Rep-Brochure.pdf', PDF);
  const csrf = async () => (await (await ctx.request.get(env.base + '/api/csrf-token')).json()).csrfToken;
  const t = await csrf(); const lg = await ctx.request.fetch(env.base + '/api/auth/login', { method: 'POST', headers: { 'x-csrf-token': t, 'content-type': 'application/json' }, data: { identifier: 'e_rep', username: 'e_rep', password: 'Passw0rd!x' } }); assert.ok(lg.ok(), 'login ' + lg.status());
  const api = async (m, u, b) => { const r = await ctx.request.fetch(env.base + u, { method: m, headers: { 'x-csrf-token': await csrf(), 'content-type': 'application/json' }, data: b }); return { s: r.status(), j: await r.json().catch(() => ({})) }; };
  const errs = []; page = await ctx.newPage(); page.setDefaultTimeout(8000); page.on('pageerror', (e) => errs.push(e.message)); page.on('dialog', (d) => d.accept());
  await page.goto(env.base + '/rep.html', { waitUntil: 'load' });
  await step('rep dashboard loads for a country representative', async () => { await page.waitForSelector('.dash-side [data-view="profile-country"]'); await page.waitForTimeout(800); assert.ok(/e_rep|Representative/i.test(await page.textContent('body'))); });
  await step('country profile form shows office + representative fields', async () => { await nav('profile-country'); await page.waitForSelector('[data-country-profile] [name=rep_name]'); assert.strictEqual(await page.locator('[data-country-profile] [name=name]').inputValue(), 'Ghana'); assert.strictEqual(await page.locator('[data-country-profile] [name=rep_name]').inputValue(), 'Teddy Guh'); });
  await step('rep picks photograph from Media Library and saves profile', async () => {
    const f = page.locator('[data-country-profile]'); await f.locator('[name=rep_title]').fill('Country Representative, Ghana (updated)'); await f.locator('[name=rep_bio]').fill('Rep-written biography.'); await f.locator('[name=public_contact]').check(); await f.locator('[name=rep_email]').fill('teddy@example.org');
    await f.locator('[name=rep_photo] + div button').first().click(); await page.waitForTimeout(600); const pk = page.locator('div[data-cms-overlay]').last(); await pk.locator('[data-q]').fill('teddy'); await page.waitForTimeout(700); await pk.locator('.mcard').first().click(); await page.waitForTimeout(400);
    await f.locator('button[type=submit]').click(); await page.waitForTimeout(900); const g = env.db.prepare("SELECT * FROM countries WHERE id='ghana'").get();
    assert.strictEqual(g.rep_bio, 'Rep-written biography.'); assert.strictEqual(g.public_contact, 1); assert.ok(/teddy-guh\.jpg/.test(g.rep_photo), g.rep_photo); assert.strictEqual(g.rep_user_id, env.ids.rep); assert.strictEqual(g.published, 1);
  });
  await step('rep uploads a NEW photograph directly from the picker', async () => {
    const f = page.locator('[data-country-profile]'); await f.locator('[name=rep_photo] + div button').first().click(); await page.waitForTimeout(500); const pk = page.locator('div[data-cms-overlay]').last(); await pk.locator('[data-file]').setInputFiles(photo); await page.waitForTimeout(1500);
    assert.ok(env.db.prepare("SELECT 1 FROM media WHERE original_name='rep-photo.png' AND uploaded_by=?").get(env.ids.rep)); assert.strictEqual(await page.locator('div[data-cms-overlay]').count(), 0, 'picker should close after a single upload');
    assert.ok(/\/api\/files\//.test(await f.locator('[name=rep_photo]').inputValue()));
  });
  await step('rep cannot see private admin files, other countries, or admin tools', async () => {
    const list = await api('GET', '/api/media'); assert.strictEqual(list.s, 200); assert.ok(list.j.items.every((m) => m.visibility === 'public' || m.uploaded_by === env.ids.rep));
    assert.strictEqual((await api('GET', '/api/users')).s, 403); assert.strictEqual((await api('PUT', '/api/countries/kenya', { city: 'Hacked' })).s, 403); assert.strictEqual((await api('PUT', '/api/countries/ghana/representative', { userId: env.ids.rep2 })).s, 403);
    assert.strictEqual((await api('POST', '/api/content/hero_slides', { image: 'x.jpg' })).s, 403); assert.strictEqual((await api('PUT', '/api/dashboard/homepage-sections/hero', { visible: false })).s, 403); assert.strictEqual((await api('GET', '/api/dashboard/gallery-auto')).s, 403);
  });
  await step('rep creates news (pending) and cannot self-publish', async () => {
    await nav('articles'); await page.click('[data-view-panel="articles"] [data-new]'); const o = page.locator('#modal, [data-modal-body]').first(); await page.waitForSelector('[data-content-form]'); const f = page.locator('[data-content-form]');
    await f.locator('[name=title]').fill('Rep news'); await f.locator('[name=body]').fill('Body'); await f.getByText('Choose / upload').first().click(); await page.waitForTimeout(500); const pk = page.locator('div[data-cms-overlay]').last(); await pk.locator('[data-q]').fill('news-2'); await page.waitForTimeout(700); await pk.locator('.mcard').first().click(); await page.waitForTimeout(300);
    await f.locator('button[type=submit]').click(); await page.waitForTimeout(900); const a = env.db.prepare("SELECT * FROM articles WHERE title='Rep news'").get(); assert.ok(a); assert.strictEqual(a.approval_status, 'pending'); assert.strictEqual(a.country_id, 'ghana'); assert.ok(/news-2/.test(a.image));
    const pubList = await (await ctx.request.get(env.base + '/api/public/articles')).json(); assert.ok(!pubList.items.some((i) => i.title === 'Rep news'), 'pending must not be public');
    const forge = await api('PATCH', '/api/content/articles/' + a.id + '/status', { approvalStatus: 'approved', published: true }); assert.strictEqual(forge.s, 403);
    const forge2 = await api('PUT', '/api/content/articles/' + a.id, { title: 'Rep news', country_id: 'kenya' }); assert.strictEqual(env.db.prepare('SELECT country_id v FROM articles WHERE id=?').get(a.id).v, 'ghana');
  });
  await step('rep attaches a PDF to own news; hidden until admin approves', async () => {
    await nav('articles'); await page.locator('[data-view-panel="articles"] tr', { hasText: 'Rep news' }).locator('[data-edit]').click(); await page.waitForSelector('[data-content-form] [data-att] [data-add]', { timeout: 6000 });
    await page.locator('[data-content-form] [data-att] [data-add]').click(); await page.waitForTimeout(400); const pk = page.locator('div[data-cms-overlay]').last(); await pk.locator('[data-file]').setInputFiles(pdf); await page.waitForTimeout(1500);
    const a = env.db.prepare("SELECT id FROM articles WHERE title='Rep news'").get(); assert.strictEqual(env.db.prepare("SELECT COUNT(*) n FROM content_attachments WHERE content_type='articles' AND content_id=?").get(a.id).n, 1);
    assert.strictEqual((await (await ctx.request.get(env.base + '/api/public/attachments/articles/' + a.id)).json()).items.length, 0, 'pending record shows no public attachments');
    const other = env.db.prepare("SELECT id FROM events LIMIT 1").get(); const m = env.db.prepare('SELECT id FROM media LIMIT 1').get(); assert.strictEqual((await api('POST', '/api/attachments/events/' + other.id, { media_id: m.id })).s, 403, 'cannot attach to others\' records');
  });
  await step('rep edits and deletes own submission', async () => {
    await page.evaluate(() => document.querySelector('[data-modal]').classList.remove('open')); await nav('articles'); await page.waitForSelector('[data-view-panel="articles"] tr'); await page.locator('[data-view-panel="articles"] tr', { hasText: 'Rep news' }).locator('[data-del]').click(); await page.waitForTimeout(800); assert.ok(!env.db.prepare("SELECT 1 FROM articles WHERE title='Rep news'").get());
  });
  await step('rep cannot delete admin media; can delete own upload', async () => {
    const adminFile = env.db.prepare("SELECT id FROM media WHERE storage='static' LIMIT 1").get(); assert.strictEqual((await api('DELETE', '/api/media/' + adminFile.id)).s, 403);
    const own = env.db.prepare("SELECT id FROM media WHERE uploaded_by=? LIMIT 1").get(env.ids.rep); assert.ok(own); const r = await api('DELETE', '/api/media/' + own.id); assert.ok([200, 409].includes(r.s), 'status ' + r.s);
  });
  await step('no uncaught JavaScript errors on the rep page', async () => { assert.deepStrictEqual(errs, []); });
  console.log('\n==== REP: ' + results.filter((r) => r[0] === 'PASS').length + ' passed, ' + results.filter((r) => r[0] === 'FAIL').length + ' failed ===='); await browser.close(); env.close(); process.exit(results.some((r) => r[0] === 'FAIL') ? 1 : 0);
})().catch((e) => { console.error('HARNESS FAIL', e); process.exit(2); });
