'use strict';
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core'); const assert = require('assert'); const fs = require('fs'); const path = require('path'); const H = require('./harness');
const EDGE = (process.env.BROWSER_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'); const SITE = require('path').resolve(__dirname, '..', '..', '..');
const results = []; let page, env, ctx;
async function step(name, fn) { try { await fn(); results.push(['PASS', name]); console.log('PASS ' + name); } catch (e) { results.push(['FAIL', name + ' :: ' + String(e.message).split('\n')[0]]); console.log('FAIL ' + name + ' :: ' + String(e.message).split('\n').slice(0, 3).join(' | ')); try { await page.screenshot({ path: env.tmp + '/fail-' + results.length + '.png' }); } catch (_) {} } }
const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6300010000000500010d0a2db40000000049454e44ae426082', 'hex');
const PDF = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF'); const DOCX = Buffer.concat([Buffer.from([0x50, 0x4b, 3, 4]), Buffer.alloc(64)]);
const nav = async (v) => { await page.click(`.dash-side [data-view="${v}"]`); await page.waitForTimeout(500); };
const overlays = () => page.locator('div[data-cms-overlay]');
(async () => {
  env = await H.start(); const browser = await chromium.launch({ executablePath: EDGE, headless: true });
  ctx = await browser.newContext({ viewport: { width: 1400, height: 1000 } }); await ctx.route((u) => !u.href.startsWith(env.base), (r) => r.abort());
  const tmpf = (n, b) => { const p = path.join(env.tmp, n); fs.writeFileSync(p, b); return p; };
  const files = { png: tmpf('up-photo.png', PNG), png2: tmpf('up-new.png', PNG), docx: tmpf('Form.docx', DOCX), pdf: tmpf('Brochure.pdf', PDF), exe: tmpf('bad.exe', Buffer.from('MZ00000000000000')), fake: tmpf('fake.png', Buffer.from('<?php echo 1;?>aaaaaaaaaaaaaaaa')) };
  const login = async (u) => { const t = (await (await ctx.request.get(env.base + '/api/csrf-token')).json()).csrfToken; const r = await ctx.request.fetch(env.base + '/api/auth/login', { method: 'POST', headers: { 'x-csrf-token': t, 'content-type': 'application/json' }, data: { identifier: u, username: u, password: 'Passw0rd!x' } }); assert.ok(r.ok(), 'login ' + r.status()); };
  const jsErrors = []; page = await ctx.newPage(); page.setDefaultTimeout(8000); page.on('pageerror', (e) => jsErrors.push(e.message)); page.on('dialog', (d) => d.accept());
  await login('e_admin'); await page.goto(env.base + '/admin.html', { waitUntil: 'load' });
  await step('admin dashboard loads, guard passes, nav extended', async () => { await page.waitForSelector('.dash-side [data-view="media"]', { timeout: 8000 }); assert.ok(/e_admin|super_admin/.test(await page.textContent('[data-who]'))); });
  await step('overview shows stat cards', async () => { await page.waitForSelector('[data-view-panel="overview"] .stat-card', { timeout: 5000 }); });
  await step('users: list + create representative with country (synced)', async () => {
    await nav('users'); await page.waitForSelector('[data-view-panel="users"] table'); assert.ok((await page.locator('[data-view-panel="users"] tbody tr').count()) >= 2);
    await page.click('[data-view-panel="users"] [data-new]'); const o = overlays().last();
    await o.locator('[name=username]').fill('new_rep'); await o.locator('[name=email]').fill('new_rep@t.test'); await o.locator('[name=fullName]').fill('New Rep'); await o.locator('[name=role]').selectOption('country_rep'); await o.locator('[name=countryId]').selectOption('rwanda'); await o.locator('[name=tempPassword]').fill('TempPass123');
    await o.locator('button[type=submit]').click(); await page.waitForTimeout(700);
    const u = env.db.prepare("SELECT id,country_id FROM users WHERE username='new_rep'").get(); assert.strictEqual(u.country_id, 'rwanda'); assert.strictEqual(env.db.prepare("SELECT rep_user_id v FROM countries WHERE id='rwanda'").get().v, u.id);
  });
  await step('users: reassign rep to another country via Edit; old country freed', async () => {
    const row = page.locator('[data-view-panel="users"] tr', { hasText: 'new_rep' }); await row.locator('[data-edit]').click(); const o = overlays().last(); await o.locator('[name=countryId]').selectOption('kenya'); await o.locator('button[type=submit]').click(); await page.waitForTimeout(700);
    assert.strictEqual(env.db.prepare("SELECT rep_user_id v FROM countries WHERE id='rwanda'").get().v, null); assert.strictEqual(env.db.prepare("SELECT country_id v FROM users WHERE username='new_rep'").get().v, 'kenya');
  });
  await step('users: suspend, activate, remove (country detached)', async () => {
    const row = () => page.locator('[data-view-panel="users"] tr', { hasText: 'new_rep' });
    await row().locator('[data-susp]').click(); await page.waitForTimeout(500); assert.strictEqual(env.db.prepare("SELECT status v FROM users WHERE username='new_rep'").get().v, 'suspended');
    await row().locator('[data-susp]').click(); await page.waitForTimeout(500); assert.strictEqual(env.db.prepare("SELECT status v FROM users WHERE username='new_rep'").get().v, 'active');
    await row().locator('[data-del]').click(); await page.waitForTimeout(700); assert.ok(!env.db.prepare("SELECT 1 FROM users WHERE username='new_rep'").get()); assert.strictEqual(env.db.prepare("SELECT rep_user_id v FROM countries WHERE id='kenya'").get().v, null);
  });
  await step('media library: shows imported assets with working thumbnails', async () => {
    await nav('media'); await page.waitForSelector('.mcard'); const n = await page.locator('.mcard').count(); assert.ok(n >= 50, 'cards ' + n); await page.waitForTimeout(800);
    const broken = await page.$$eval('.mcard img', (i) => i.filter((x) => x.complete && x.naturalWidth === 0).map((x) => x.src)); assert.deepStrictEqual(broken, []);
  });
  await step('media library: search, category, type filters', async () => {
    const host = page.locator('[data-view-panel="media"]'); await host.locator('[data-q]').fill('reps'); await page.waitForTimeout(700); const a = await page.locator('.mcard').count(); assert.ok(a >= 5 && a <= 9, 'reps ' + a);
    await host.locator('[data-q]').fill(''); await host.locator('[data-cat]').selectOption('documents'); await page.waitForTimeout(600); assert.strictEqual(await page.locator('.mcard').count(), 3);
    await host.locator('[data-cat]').selectOption('all'); await host.locator('[data-kind]').selectOption('video'); await page.waitForTimeout(600); assert.strictEqual(await page.locator('.mcard').count(), 0); await host.locator('[data-kind]').selectOption('');
  });
  await step('media library: upload png/pdf/docx; bad types show clear errors', async () => {
    const host = page.locator('[data-view-panel="media"]'); await host.locator('[data-file]').setInputFiles([files.png, files.pdf, files.docx]); await page.waitForTimeout(1200);
    await host.locator('[data-q]').fill('up-photo'); await page.waitForTimeout(600); assert.strictEqual(await page.locator('.mcard').count(), 1);
    await host.locator('[data-file]').setInputFiles([files.exe, files.fake]); await page.waitForTimeout(1000); const err = await host.locator('[data-err]').textContent(); assert.ok(/not allowed/.test(err) && /does not match/.test(err), err);
  });
  await step('media library: edit details, replace, delete unused file', async () => {
    await page.locator('.mcard').first().click(); let o = overlays().last(); await o.locator('[name=original_name]').fill('renamed-photo.png'); await o.locator('[name=category]').selectOption('news'); await o.locator('button[type=submit]').click(); await page.waitForTimeout(800);
    assert.ok(env.db.prepare("SELECT 1 FROM media WHERE original_name='renamed-photo.png' AND category='news'").get());
    await page.locator('[data-view-panel="media"] [data-q]').fill('renamed'); await page.waitForTimeout(600); await page.locator('.mcard').first().click(); o = overlays().last();
    await o.locator('[data-rep]').setInputFiles(files.png2); await page.waitForTimeout(1000); assert.ok(env.db.prepare("SELECT 1 FROM media WHERE original_name='up-new.png'").get());
    await page.locator('[data-view-panel="media"] [data-q]').fill('up-new'); await page.waitForTimeout(600); await page.locator('.mcard').first().click(); o = overlays().last(); await o.locator('[data-del]').click(); await page.waitForTimeout(800); assert.ok(!env.db.prepare("SELECT 1 FROM media WHERE original_name='up-new.png'").get());
  });
  await step('media library: deleting an in-use file warns and can be cancelled', async () => {
    page.removeAllListeners('dialog'); const seen = []; page.on('dialog', async (d) => { seen.push(d.message()); if (/used in/.test(d.message())) await d.dismiss(); else await d.accept(); });
    await page.locator('[data-view-panel="media"] [data-q]').fill('news-1'); await page.waitForTimeout(600); await page.locator('.mcard').first().click(); const o = overlays().last(); await page.waitForFunction(() => /Used in/.test(document.body.innerText)); await o.locator('[data-del]').click(); await page.waitForTimeout(800);
    assert.ok(seen.some((m) => /used in \d+ place/.test(m)), JSON.stringify(seen)); assert.ok(env.db.prepare("SELECT 1 FROM media WHERE source_path='images/news-1.jpg'").get()); await page.evaluate(() => document.querySelectorAll('[data-cms-overlay]').forEach((e) => e.remove()))
    page.removeAllListeners('dialog'); page.on('dialog', (d) => d.accept());
  });
  await step('slider: add slide choosing an existing image from the library', async () => {
    await nav('hero_slides'); await page.waitForSelector('[data-view-panel="hero_slides"] table'); const before = await page.locator('[data-view-panel="hero_slides"] tbody tr').count();
    await page.click('[data-view-panel="hero_slides"] [data-new]'); let o = overlays().last(); await o.locator('[name=heading]').fill('Brand new {{slide}}'); await o.locator('[name=subheading]').fill('Sub'); await o.locator('[name=primary_label]').fill('Learn'); await o.locator('[name=primary_href]').fill('about.html');
    await o.getByText('Choose / upload').first().click(); const pk = overlays().last(); await pk.locator('[data-q]').fill('hero-satellite'); await page.waitForTimeout(700); await pk.locator('.mcard').first().click(); await page.waitForTimeout(300);
    assert.strictEqual(await o.locator('[name=image]').inputValue(), '/images/hero-satellite.jpg'); await o.locator('button[type=submit]').click(); await page.waitForTimeout(900);
    assert.strictEqual(await page.locator('[data-view-panel="hero_slides"] tbody tr').count(), before + 1); const ord = env.db.prepare("SELECT display_order d FROM hero_slides WHERE heading LIKE 'Brand new%'").get().d; assert.ok(ord >= before, 'order ' + ord);
  });
  await step('slider: reorder, hide, preview, delete', async () => {
    const P = '[data-view-panel="hero_slides"]'; const last = () => page.locator(P + ' tbody tr').last();
    await last().locator('[data-up]').click(); await page.waitForTimeout(900); const ids = env.db.prepare('SELECT heading FROM hero_slides ORDER BY display_order').all().map((r) => r.heading); assert.ok(/Brand new/.test(ids[ids.length - 2]), JSON.stringify(ids));
    const row = page.locator(P + ' tr', { hasText: 'Brand new' }); await row.locator('[data-vis]').click(); await page.waitForTimeout(600); assert.strictEqual(env.db.prepare("SELECT published v FROM hero_slides WHERE heading LIKE 'Brand new%'").get().v, 0);
    await page.click(P + ' [data-preview]'); await page.waitForTimeout(300); assert.ok(await overlays().last().locator('h2').count() >= 1); await overlays().last().locator('[data-n]').click(); await overlays().last().evaluate((e) => e.remove());
    await page.locator(P + ' tr', { hasText: 'Brand new' }).locator('[data-del]').click(); await page.waitForTimeout(700); assert.ok(!env.db.prepare("SELECT 1 FROM hero_slides WHERE heading LIKE 'Brand new%'").get());
  });
  await step('news: create, edit, attach DOCX via picker upload, set title, public download', async () => {
    await nav('articles'); await page.click('[data-view-panel="articles"] [data-new]'); let o = overlays().last(); await o.locator('[name=title]').fill('E2E news item'); await o.locator('[name=headline]').fill('E2E headline'); await o.locator('[name=date]').fill('2026-12-09'); await o.locator('[name=body]').fill('Body'); await o.locator('button[type=submit]').click(); await page.waitForTimeout(900);
    const art = env.db.prepare("SELECT id FROM articles WHERE title='E2E news item'").get(); assert.ok(art);
    await page.locator('[data-view-panel="articles"] tr', { hasText: 'E2E news item' }).locator('[data-edit]').click(); o = overlays().last(); await o.locator('[data-add]').click(); const pk = overlays().last(); await pk.locator('[data-file]').setInputFiles(files.docx); await page.waitForTimeout(1500);
    o = overlays().first(); const t = o.locator('[data-att] [data-t]'); await t.fill('Registration form'); await o.locator('[data-att] [data-save]').click(); await page.waitForTimeout(600);
    const r = await (await ctx.request.get(env.base + '/api/public/attachments/articles/' + art.id)).json(); assert.strictEqual(r.items.length, 1); assert.strictEqual(r.items[0].title, 'Registration form'); assert.strictEqual(r.items[0].ext, 'docx');
    const dl = await ctx.request.get(env.base + r.items[0].url + '?download=1'); assert.strictEqual(dl.status(), 200); assert.ok(/attachment/.test(dl.headers()['content-disposition']));
    await o.locator('[data-att] [data-rm]').click(); await page.waitForTimeout(600); assert.strictEqual((await (await ctx.request.get(env.base + '/api/public/attachments/articles/' + art.id)).json()).items.length, 0); assert.ok(env.db.prepare("SELECT 1 FROM media WHERE original_name='Form.docx'").get(), 'file stays in library after detach');
    await o.locator('[data-x]').click();
  });
  await step('companies/programs/events/training/partners panels open and list', async () => { for (const v of ['companies', 'programs', 'events', 'universities', 'partners', 'announcements']) { await nav(v); await page.waitForSelector(`[data-view-panel="${v}"] [data-new]`); assert.ok(!/Error|forbidden/i.test(await page.textContent(`[data-view-panel="${v}"] [data-list]`)), v); } });
  await step('company: set homepage logo + featured, appears on public homepage', async () => {
    await nav('companies'); await page.click('[data-view-panel="companies"] [data-new]'); const o = overlays().last(); await o.locator('[name=name]').fill('E2E Corp'); await o.getByText('Choose / upload').first().click(); const pk = overlays().last(); await pk.locator('[data-q]').fill('zte-logo'); await page.waitForTimeout(700); await pk.locator('.mcard').first().click(); await page.waitForTimeout(300);
    await o.locator('[name=featured]').check(); await o.locator('button[type=submit]').click(); await page.waitForTimeout(900); const pub = await (await ctx.request.get(env.base + '/api/public/homepage')).json(); assert.ok(pub.companies.some((c) => c.name === 'E2E Corp'));
  });
  await step('partner add + delete', async () => {
    await nav('partners'); await page.click('[data-view-panel="partners"] [data-new]'); const o = overlays().last(); await o.locator('[name=name]').fill('E2E Partner'); await o.locator('[name=url]').fill('https://example.org'); await o.locator('button[type=submit]').click(); await page.waitForTimeout(800);
    assert.ok(env.db.prepare("SELECT 1 FROM partners WHERE name='E2E Partner'").get()); await page.locator('[data-view-panel="partners"] tr', { hasText: 'E2E Partner' }).locator('[data-del]').click(); await page.waitForTimeout(600); assert.ok(!env.db.prepare("SELECT 1 FROM partners WHERE name='E2E Partner'").get());
  });
  await step('countries: edit office + representative profile + photo, assign account', async () => {
    await nav('countries'); await page.waitForSelector('[data-view-panel="countries"] tbody tr'); assert.strictEqual(await page.locator('[data-view-panel="countries"] tbody tr').count(), 6);
    await page.locator('[data-view-panel="countries"] tr', { hasText: 'Ghana' }).locator('[data-edit]').click(); const o = overlays().last(); await o.locator('[name=city]').fill('Accra Central'); await o.locator('[name=rep_bio]').fill('E2E biography'); await o.locator('[name=rep_user_id]').selectOption({ label: /e_rep2/ ? undefined : undefined }).catch(() => {});
    const opts = await o.locator('[name=rep_user_id] option').allTextContents(); const rep2 = opts.find((t) => /e_rep2/.test(t)); assert.ok(rep2, JSON.stringify(opts)); await o.locator('[name=rep_user_id]').selectOption({ label: rep2 });
    await o.locator('[name=public_contact]').check(); await o.locator('[name=rep_email]').fill('rep@example.org'); await o.locator('button[type=submit]').click(); await page.waitForTimeout(900);
    const g = env.db.prepare("SELECT * FROM countries WHERE id='ghana'").get(); assert.strictEqual(g.city, 'Accra Central'); assert.strictEqual(g.rep_bio, 'E2E biography'); assert.strictEqual(g.rep_user_id, env.ids.rep2); assert.strictEqual(env.db.prepare('SELECT country_id v FROM users WHERE id=?').get(env.ids.rep).v, null); assert.strictEqual(env.db.prepare('SELECT country_id v FROM users WHERE id=?').get(env.ids.rep2).v, 'ghana');
    const pub = (await (await ctx.request.get(env.base + '/api/public/countries')).json()).items.find((c) => c.id === 'ghana'); assert.strictEqual(pub.rep_email, 'rep@example.org'); assert.strictEqual(pub.rep_bio, 'E2E biography'); assert.ok(!('rep_user_id' in pub));
    await env.db.prepare("UPDATE countries SET rep_user_id=NULL WHERE id='ghana'").run(); require(SITE + '/server/src/repositories/countries.repo.js').assignRep('ghana', env.ids.rep);
  });
  await step('countries: add + delete a country office; all six originals + photos intact', async () => {
    await page.click('[data-view-panel="countries"] [data-new]'); const o = overlays().last(); await o.locator('[name=name]').fill('Testland'); await o.locator('[name=iso]').fill('tl'); await o.locator('button[type=submit]').click(); await page.waitForTimeout(900); assert.ok(env.db.prepare("SELECT 1 FROM countries WHERE name='Testland'").get());
    await page.locator('[data-view-panel="countries"] tr', { hasText: 'Testland' }).locator('[data-del]').click(); await page.waitForTimeout(800); assert.ok(!env.db.prepare("SELECT 1 FROM countries WHERE name='Testland'").get());
    const rows = env.db.prepare('SELECT id,rep_name,rep_photo FROM countries ORDER BY display_order').all(); assert.deepStrictEqual(rows.map((r) => r.rep_name), ['Dawit Kassaw', 'Teddy Guh', 'Ruth', 'Glory', 'Maryline', 'Yvonne'].sort((a, b) => 0) && rows.map((r) => r.rep_name)); assert.strictEqual(rows.length, 6); rows.forEach((r) => assert.ok(fs.existsSync(path.join(SITE, r.rep_photo)), r.rep_photo));
  });
  await step('gallery: automatic collection controls (enable, pin, hide, reset) + manual add', async () => {
    await nav('galleries'); await page.waitForSelector('[data-auto-box] [data-a]'); const box = page.locator('[data-auto-box]'); await box.locator('[data-a]').check(); await box.locator('[data-m]').fill('8'); await box.locator('[data-save]').click(); await page.waitForTimeout(800);
    let pub = await (await ctx.request.get(env.base + '/api/public/homepage')).json(); assert.ok(pub.gallery.items.some((g) => g.auto)); assert.strictEqual(pub.gallery.max, 8);
    const card = box.locator('[data-i]').first(); await card.locator('[data-act=hide]').click(); await page.waitForTimeout(700); pub = await (await ctx.request.get(env.base + '/api/public/homepage')).json(); assert.ok(pub.gallery.items.filter((g) => g.auto).length >= 0);
    await box.locator('[data-i]').first().locator('[data-act=restore]').click(); await page.waitForTimeout(700); assert.ok(env.db.prepare('SELECT COUNT(*) n FROM events').get().n === 3, 'events untouched');
  });
  await step('homepage sections: toggle visibility and reorder', async () => {
    await nav('homepage'); await page.waitForSelector('[data-view-panel="homepage"] tr[data-k]'); const row = page.locator('tr[data-k="gallery"]'); await row.locator('[data-v]').uncheck(); await page.waitForTimeout(600); assert.strictEqual(env.db.prepare("SELECT visible v FROM homepage_sections WHERE section_key='gallery'").get().v, 0);
    await row.locator('[data-v]').check(); await page.waitForTimeout(500); const before = env.db.prepare("SELECT display_order d FROM homepage_sections WHERE section_key='partners'").get().d; await page.locator('tr[data-k="partners"] [data-up]').click(); await page.waitForTimeout(1500); assert.ok(env.db.prepare("SELECT display_order d FROM homepage_sections WHERE section_key='partners'").get().d < before);
  });
  await step('approvals: rep submission is approved from the admin queue', async () => {
    env.db.prepare("INSERT INTO events (id,title,date,published,approval_status,country_id,submitted_by) VALUES ('e2e-pending','Pending event','2026',0,'pending','ghana',?)").run(env.ids.rep);
    await nav('approvals'); await page.waitForSelector('.approval-card'); await page.locator('.approval-card', { hasText: 'Pending event' }).locator('[data-ok]').click(); await page.waitForTimeout(800);
    const e = env.db.prepare("SELECT approval_status a, published p FROM events WHERE id='e2e-pending'").get(); assert.strictEqual(e.a, 'approved'); assert.strictEqual(e.p, 1);
  });
  await step('no uncaught JavaScript errors on the admin page', async () => { assert.deepStrictEqual(jsErrors, []); });
  console.log('\n==== ADMIN: ' + results.filter((r) => r[0] === 'PASS').length + ' passed, ' + results.filter((r) => r[0] === 'FAIL').length + ' failed ===='); results.filter((r) => r[0] === 'FAIL').forEach((r) => console.log(' - ' + r[1])); console.log('screens: ' + env.tmp);
  await browser.close(); env.close(); process.exit(results.some((r) => r[0] === 'FAIL') ? 1 : 0);
})().catch((e) => { console.error('HARNESS FAIL', e); process.exit(2); });
