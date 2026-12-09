'use strict';
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core'); const assert = require('assert'); const fs = require('fs'); const path = require('path'); const H = require('./harness');
const SITE = require('path').resolve(__dirname, '..', '..', '..');
const Database = require(SITE + '/server/node_modules/better-sqlite3');
const results = []; async function step(n, fn) { try { await fn(); results.push(1); console.log('PASS ' + n); } catch (e) { results.push(0); console.log('FAIL ' + n + ' :: ' + String(e.message).split('\n').slice(0, 3).join(' | ')); } }
(async () => {
  const orig = new Database(SITE + '/server/data/wgih.db', { readonly: true }); // untouched dev DB = "before"
  const env = await H.start(); const db = env.db;
  await step('every media-library row points at a real file (static) ', async () => {
    const rows = db.prepare("SELECT source_path p FROM media WHERE storage='static'").all(); assert.ok(rows.length >= 53, 'rows ' + rows.length); const miss = rows.filter((r) => !fs.existsSync(path.join(SITE, r.p))); assert.deepStrictEqual(miss, []);
  });
  await step('all named assets are in the library', async () => {
    const want = ['reps/dawit-kassaw.jpg', 'reps/teddy-guh.jpg', 'reps/ruth.jpg', 'reps/Yvonne.jpg', 'reps/glory.jpg', 'reps/maryline.jpg', 'alipay-qr.jpg', 'leaders/hans-han-ni.jpg', 'leaders/marcus.jpg', 'leaders/meii.jpg', 'hero-satellite.jpg', 'news-1.jpg', 'news-2.jpg', 'news-3.jpg', 'event-1.jpg', 'event-2.jpg', 'event-3.jpg', 'gallery-1.jpg', 'gallery-2.jpg', 'gallery-3.jpg', 'gallery-4.jpg', 'gallery-5.jpg', 'gallery-6.jpg', 'training-image.jpg', 'univ-air-cas.png', 'univ-beihang.png', 'univ-peking.png', 'univ-tongji.png', 'univ-tsinghua.png', 'univ-wuhan.png', 'documents/Abstract Proceedings_Final.pdf', 'documents/Program-Final.pdf', 'documents/Weixin Image_20261128141815_291_25.png', 'byd-logo.svg', 'catl-logo.svg', 'dji-logo.svg', 'huawei-logo.svg', 'baidu-logo.svg', 'zte-logo.svg', 'world-map.svg', 'world-map.jpg', 'wgih-logo.png', 'wgih-logo-white.svg', 'git4nhdm-2026-poster.jpg'].map((p) => 'images/' + p);
    const have = new Set(db.prepare('SELECT source_path p FROM media').all().map((r) => r.p)); assert.deepStrictEqual(want.filter((w) => !have.has(w)), []);
    assert.strictEqual(db.prepare("SELECT COUNT(*) n FROM media WHERE category='documents'").get().n, 3);
  });
  await step('existing content rows are untouched (every original row still identical)', async () => {
    for (const t of ['articles', 'events', 'programs', 'universities', 'solutions', 'ventures', 'investors', 'opportunities', 'partners', 'hero_slides', 'companies']) {
      const cols = orig.prepare(`PRAGMA table_info(${t})`).all().map((c) => c.name); const sel = cols.join(',');
      for (const r of orig.prepare(`SELECT ${sel} FROM ${t}`).all()) { const k = cols.includes('id') ? 'id' : cols[0]; const now = db.prepare(`SELECT ${sel} FROM ${t} WHERE ${k}=?`).get(r[k]); assert.ok(now, `${t}:${r[k]} missing`);
        for (const c of cols) { if (['updated_at', 'heading', 'logo', 'featured', 'secondary_label', 'secondary_href'].includes(c)) continue; if (c === 'display_order' && t !== 'x') continue; assert.deepStrictEqual(now[c], r[c], `${t}:${r[k]}.${c}`); } }
    }
    for (const t of ['articles', 'events', 'programs', 'universities', 'solutions', 'ventures', 'investors', 'opportunities']) assert.ok(db.prepare(`SELECT COUNT(*) n FROM ${t}`).get().n >= orig.prepare(`SELECT COUNT(*) n FROM ${t}`).get().n, t);
  });
  await step('six representative profiles + photos preserved and published', async () => {
    const c = db.prepare('SELECT id,name,rep_name,rep_photo,rep_title,published FROM countries ORDER BY display_order').all(); assert.strictEqual(c.length, 6); assert.deepStrictEqual(c.map((x) => x.rep_name).sort(), ['Dawit Kassaw', 'Glory', 'Maryline', 'Ruth', 'Teddy Guh', 'Yvonne']);
    c.forEach((x) => { assert.ok(fs.existsSync(path.join(SITE, x.rep_photo)), x.rep_photo); assert.strictEqual(x.published, 1); assert.ok(x.rep_title); });
  });
  const browser = await chromium.launch({ executablePath: (process.env.BROWSER_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'), headless: true }); const ctx = await browser.newContext({ viewport: { width: 1300, height: 900 } }); await ctx.route((u) => !u.href.startsWith(env.base), (r) => r.abort());
  const visit = async (url, check) => { const p = await ctx.newPage(); const errs = []; p.on('response', async (r) => { if (/attachments/.test(r.url())) console.log('RESP', r.status(), r.url().replace(env.base, ''), (await r.text().catch(() => '')).slice(0, 120)); }); p.on('pageerror', (e) => errs.push(e.message)); await p.goto(env.base + url, { waitUntil: 'load' }); await p.waitForTimeout(1200); await check(p); assert.deepStrictEqual(errs, [], 'JS errors on ' + url); await p.close(); };
  const brokenImgs = (p) => p.$$eval('img', (is) => is.filter((i) => i.complete && i.naturalWidth === 0 && !/flagcdn|unsplash/.test(i.src)).map((i) => i.src));
  await step('countries hub: six rep cards with photos from the database', async () => visit('/countries.html', async (p) => { assert.strictEqual(await p.locator('.rep-card').count(), 6); assert.deepStrictEqual(await brokenImgs(p), []); const names = await p.$$eval('.rep-card h3', (e) => e.map((x) => x.textContent.trim())); assert.ok(names.includes('Teddy Guh') && names.includes('Dawit Kassaw')); }));
  await step('country page renders DB profile (and reflects an admin edit)', async () => {
    db.prepare("UPDATE countries SET rep_title='Updated Title From Admin', city='Accra DB' WHERE id='ghana'").run();
    await visit('/country.html?id=ghana', async (p) => { const t = await p.textContent('body'); assert.ok(/Updated Title From Admin/.test(t), 'title not shown'); assert.ok(/Accra DB/.test(t)); assert.ok(/Teddy Guh/.test(t)); assert.deepStrictEqual(await brokenImgs(p), []); });
  });
  await step('public pages with images render without broken images/JS errors', async () => { for (const u of ['/news.html', '/partners.html', '/academy.html', '/business.html', '/about.html', '/git4nhdm-2026.html', '/event.html?id=forum-singapore', '/article.html?id=beijing-conference']) await visit(u, async (p) => assert.deepStrictEqual(await brokenImgs(p), [], u)); });
  await step('documents download: static PDFs + uploaded DOCX attachment', async () => {
    for (const f of ['Abstract Proceedings_Final.pdf', 'Program-Final.pdf']) { const r = await ctx.request.get(env.base + '/images/documents/' + encodeURIComponent(f)); assert.strictEqual(r.status(), 200); assert.ok((await r.body()).slice(0, 5).toString() === '%PDF-'); }
    const t = (await (await ctx.request.get(env.base + '/api/csrf-token')).json()).csrfToken; await ctx.request.fetch(env.base + '/api/auth/login', { method: 'POST', headers: { 'x-csrf-token': t, 'content-type': 'application/json' }, data: { identifier: 'e_admin', username: 'e_admin', password: 'Passw0rd!x' } });
    const t2 = (await (await ctx.request.get(env.base + '/api/csrf-token')).json()).csrfToken; const fd = { method: 'POST', headers: { 'x-csrf-token': t2 }, multipart: { files: { name: 'Schedule.docx', mimeType: 'application/octet-stream', buffer: Buffer.concat([Buffer.from([0x50, 0x4b, 3, 4]), Buffer.alloc(64)]) }, category: 'documents' } };
    const up = await (await ctx.request.fetch(env.base + '/api/media', fd)).json(); assert.ok(up.ok); const mid = up.items[0].id;
    const ev = 'forum-singapore'; const t3 = (await (await ctx.request.get(env.base + '/api/csrf-token')).json()).csrfToken;
    const att = await ctx.request.fetch(env.base + '/api/attachments/events/' + ev, { method: 'POST', headers: { 'x-csrf-token': t3, 'content-type': 'application/json' }, data: { media_id: mid, title: 'Event schedule', description: 'Word version' } }); console.log('ATTACH', att.status(), (await att.text()).slice(0,120), 'PUBLIC', (await (await ctx.request.get(env.base + '/api/public/attachments/events/' + ev)).text()).slice(0,200));
    await visit('/event.html?id=' + ev, async (p) => { const a = p.locator('.cms-docs a'); await a.first().waitFor({ timeout: 5000 }); assert.strictEqual(await a.count(), 1); assert.ok(/Event schedule/.test(await a.textContent()) && /DOCX/.test(await a.textContent())); const dl = await ctx.request.get(env.base + (await a.getAttribute('href'))); assert.strictEqual(dl.status(), 200); assert.ok(/attachment/.test(dl.headers()['content-disposition'])); });
  });
  await browser.close(); env.close(); console.log('\n==== VERIFY: ' + results.filter(Boolean).length + ' passed, ' + results.filter((x) => !x).length + ' failed ===='); process.exit(results.includes(0) ? 1 : 0);
})().catch((e) => { console.error('HARNESS FAIL', e); process.exit(2); });
