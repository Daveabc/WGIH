'use strict';
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core'); const assert = require('assert'); const H = require('./harness');
const EDGE = (process.env.BROWSER_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe');
const log = (m) => console.log('ok  ' + m);
(async () => {
  const env = await H.start();
  const browser = await chromium.launch({ executablePath: EDGE, headless: true });
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 } });
  await ctx.route((u) => !u.href.startsWith(env.base), (r) => r.abort());
  const page = await ctx.newPage();
  const errors = []; const badImg = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/flagcdn|cdnjs|favicon|Failed to load resource.*(font|cdn)/i.test(m.text())) errors.push('console: ' + m.text()); });
  page.on('response', (r) => { if (r.status() >= 400 && r.url().startsWith(env.base) && !/favicon/.test(r.url())) badImg.push(r.status() + ' ' + r.url()); });

  await page.goto(env.base + '/index.html', { waitUntil: 'load' });
  await page.waitForFunction(() => document.querySelectorAll('.slide').length >= 2);
  // 1. slider from CMS
  const slides = await page.$$eval('.slide', (s) => s.map((x) => ({ h: x.querySelector('h1').innerText.replace(/\s+/g, ' '), btns: [...x.querySelectorAll('.cta-button')].map((b) => b.innerText.trim() + '>' + b.getAttribute('href')), poster: x.classList.contains('slide-poster'), hl: !!x.querySelector('.highlight') })));
  assert.strictEqual(slides.length, 2); assert.ok(slides[0].poster && slides[0].hl && /GiT4NHDM 2026/.test(slides[0].h), JSON.stringify(slides[0]));
  assert.deepStrictEqual(slides[0].btns, ['Conference Details>git4nhdm-2026.html', 'Program>images/documents/Program-Final.pdf']); assert.ok(/Smarter World/.test(slides[1].h));
  await page.click('.nav-next'); assert.ok(await page.$eval('.slide:nth-child(2)', (e) => e.classList.contains('active'))); assert.strictEqual(await page.$$eval('.indicator', (e) => e.length), 2);
  await page.click('.nav-prev'); assert.ok(await page.$eval('.slide:nth-child(1)', (e) => e.classList.contains('active'))); log('slider from DB: headings, highlight, buttons, arrows, indicators');
  // 2. other sections
  assert.strictEqual(await page.$$eval('.news-item', (e) => e.length), 3);
  assert.strictEqual(await page.$$eval('.company-item', (e) => e.length), 16); // 8 logos duplicated for the loop
  assert.strictEqual(await page.$$eval('.event-card', (e) => e.length), 3);
  assert.strictEqual(await page.$$eval('.gallery-item', (e) => e.length), 6);
  assert.strictEqual(await page.$$eval('.partner-logo', (e) => e.length), 5);
  await page.waitForTimeout(600);
  const broken = await page.$$eval('main img', (imgs) => imgs.filter((i) => i.complete && i.naturalWidth === 0).map((i) => i.src));
  assert.deepStrictEqual(broken.filter((s) => !/flagcdn/.test(s)), [], 'broken images: ' + broken); log('news 3, companies 8 logos, events 3, gallery 6, partners 5; no broken images');
  const order = await page.$$eval('main > *', (e) => e.map((x) => x.className.split(' ')[0]));
  assert.deepStrictEqual(order.filter((c) => c), ['hero-section-wrapper', 'services-section', 'featured-sections', 'events-section', 'gallery-section', 'partners-section']); log('section order matches layout: ' + order.join(' > '));
  await page.screenshot({ path: env.tmp + '/home-1.png', fullPage: true });

  // 3. Admin changes are reflected: order + visibility + slide edit + gallery auto
  const t = (await (await ctx.request.get(env.base + '/api/csrf-token')).json()).csrfToken;
  const post = async (m, u, b) => (await ctx.request.fetch(env.base + u, { method: m, headers: { 'x-csrf-token': t, 'content-type': 'application/json' }, data: b })).json();
  const lg = await ctx.request.fetch(env.base + '/api/auth/login', { method: 'POST', headers: { 'x-csrf-token': t, 'content-type': 'application/json' }, data: { identifier: 'e_admin', username: 'e_admin', password: 'Passw0rd!x' } }); assert.ok(lg.ok(), 'login ' + lg.status());
  const t2 = (await (await ctx.request.get(env.base + '/api/csrf-token')).json()).csrfToken;
  const api = async (m, u, b) => { const r = await ctx.request.fetch(env.base + u, { method: m, headers: { 'x-csrf-token': t2, 'content-type': 'application/json' }, data: b }); return { s: r.status(), j: await r.json().catch(() => ({})) }; };
  await api('PUT', '/api/dashboard/homepage-sections/partners', { visible: false });
  await api('PUT', '/api/dashboard/homepage-sections/events', { displayOrder: 3 }); // before news/services
  const secs = (await api('GET', '/api/dashboard/homepage-sections')).j.sections.map((s) => s.section_key);
  const slide = env.db.prepare('SELECT id FROM hero_slides ORDER BY display_order LIMIT 1').get();
  const up = await api('PUT', '/api/content/hero_slides/' + slide.id, { image: 'images/git4nhdm-2026-poster.jpg', heading: 'Edited {{Heading}}', subheading: 'Edited sub', primary_label: 'Go', primary_href: 'javascript:alert(1)' }); console.log('PUT slide ->', up.s, JSON.stringify(up.j).slice(0,200));
  await api('POST', '/api/content/hero_slides', { image: 'images/event-1.jpg', heading: 'Third slide', primary_label: 'Open', primary_href: 'about.html' });
  await api('PUT', '/api/dashboard/gallery-auto', { auto: true, sources: ['events'], max: 12 });
  await page.reload({ waitUntil: 'load' }); await page.waitForFunction(() => document.querySelectorAll('.slide').length === 3);
  assert.ok(await page.$eval('.partners-section', (e) => getComputedStyle(e).display === 'none')); log('hidden section disappears from the public page');
  const ord2 = await page.$$eval('main > *', (e) => e.map((x) => x.className.split(' ')[0]).filter((c) => c)); log('reordered: ' + ord2.join(' > '));
  const h1 = await page.$eval('.slide h1', (e) => e.innerText); assert.ok(/Edited Heading/.test(h1)); assert.ok(!(await page.$$eval('.cta-button', (b) => b.some((x) => /^javascript:/i.test(x.getAttribute('href') || '') || x.innerText.trim() === 'Go'))), 'javascript: link must be dropped'); log('edited heading shown; unsafe javascript: button link blocked; new 3rd slide added');
  assert.ok((await page.$$eval('.gallery-item', (e) => e.length)) >= 6); const auto = (await api('GET', '/api/public/homepage')).j; assert.ok(auto.gallery.items.some((g) => g.auto), 'auto photos present'); log('auto gallery adds published event photos (' + auto.gallery.items.filter((g) => g.auto).length + ' auto)');
  // hide one auto photo, then restore; originals untouched
  const pic = (await api('GET', '/api/dashboard/gallery-auto')).j.candidates.find((c) => c.state === 'auto');
  await api('POST', '/api/dashboard/gallery-auto/hide', pic);
  assert.ok(!(await api('GET', '/api/public/homepage')).j.gallery.items.some((g) => g.image === pic.image)); assert.ok(env.db.prepare('SELECT 1 FROM events WHERE image=?').get(pic.image));
  await api('POST', '/api/dashboard/gallery-auto/restore', pic); assert.ok((await api('GET', '/api/public/homepage')).j.gallery.items.some((g) => g.image === pic.image)); log('hide/restore auto photo; source event untouched');
  // 4. fallback when API is down
  H.setApiUp(false); const p2 = await ctx.newPage(); await p2.goto(env.base + '/index.html', { waitUntil: 'load' }); await p2.waitForTimeout(800);
  assert.strictEqual(await p2.$$eval('.slide', (e) => e.length), 2); assert.strictEqual(await p2.$$eval('.news-item', (e) => e.length), 3); assert.strictEqual(await p2.$$eval('.partner-logo', (e) => e.length), 5); log('API down: static homepage still fully populated');
  H.setApiUp(true);
  // 5. mobile
  await page.setViewportSize({ width: 390, height: 800 }); await page.reload({ waitUntil: 'load' }); const sw = await page.evaluate(() => document.documentElement.scrollWidth); assert.ok(sw <= 400, 'horizontal overflow ' + sw); log('mobile 390px: no horizontal overflow');
  console.log('\nconsole/page errors:', errors.length ? errors : 'none'); console.log('bad responses:', badImg.length ? badImg : 'none');
  await browser.close(); env.close(); console.log('PUBLIC E2E PASSED  (screens in ' + env.tmp + ')'); process.exit(0);
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
