'use strict';
/* End-to-end smoke test on a TEMP copy of the DB. Run: npm test  (never touches production data) */
const fs = require('fs'); const os = require('os'); const path = require('path'); const assert = require('assert');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'wgih-'));
const src = path.join(__dirname, '..', 'data', 'wgih.db');
if (fs.existsSync(src)) fs.copyFileSync(src, path.join(tmp, 'wgih.db'));
Object.assign(process.env, { DB_PATH: path.join(tmp, 'wgih.db'), MEDIA_DIR: path.join(tmp, 'media'), COOKIE_SECURE: 'false',
  SESSION_SECRET: 'test', CSRF_SECRET: 'test', PORT: '0', SKIP_BACKUP: '1' });
const bcrypt = require('bcryptjs');
require('../src/db/migrate.js');
const db = require('../src/db');
const app = require('../src/app');

const mkUser = (name, role) => db.prepare(`INSERT INTO users (username,email,password_hash,role_id,status,email_verified)
  VALUES (?,?,?,(SELECT id FROM roles WHERE name=?),'active',1)`).run(name, `${name}@t.test`, bcrypt.hashSync('Passw0rd!x', 4), role).lastInsertRowid;
const adminId = Number(mkUser('t_admin', 'super_admin')); const repId = Number(mkUser('t_rep', 'country_rep')); const rep2 = Number(mkUser('t_rep2', 'country_rep'));

const server = app.listen(0, '127.0.0.1');
let base = '';
async function client(username) {
  const cookies = {};
  const jar = () => Object.entries(cookies).map(([k, v]) => `${k}=${v}`).join('; ');
  const eat = (r) => (r.headers.getSetCookie ? r.headers.getSetCookie() : []).forEach((c) => { const [kv] = c.split(';'); const i = kv.indexOf('='); cookies[kv.slice(0, i)] = kv.slice(i + 1); });
  const call = async (method, url, body) => {
    const isForm = body instanceof FormData;
    const t = await fetch(base + '/api/csrf-token', { headers: { cookie: jar() } }); eat(t);
    const token = (await t.json()).csrfToken;
    const r = await fetch(base + url, { method, headers: { cookie: jar(), 'x-csrf-token': token, ...(body && !isForm ? { 'content-type': 'application/json' } : {}) },
      body: body ? (isForm ? body : JSON.stringify(body)) : undefined });
    eat(r); let j = null; const ct = r.headers.get('content-type') || ''; if (ct.includes('json')) j = await r.json(); else await r.arrayBuffer();
    return { s: r.status, j, h: r.headers };
  };
  if (username) { const r = await call('POST', '/api/auth/login', { identifier: username, username, password: 'Passw0rd!x' }); assert.ok(r.s < 300, `login ${username} ${r.s} ${JSON.stringify(r.j)}`); }
  return call;
}
const form = (name, buf, type, extra = {}) => { const f = new FormData(); f.append('files', new Blob([buf], { type }), name); Object.entries(extra).forEach(([k, v]) => f.append(k, v)); return f; };
const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6300010000000500010d0a2db40000000049454e44ae426082', 'hex');
const PDF = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF');
const DOCX = Buffer.concat([Buffer.from([0x50, 0x4b, 3, 4]), Buffer.alloc(64)]);

(async () => {
  await new Promise((r) => (server.listening ? r() : server.once('listening', r)));
  base = `http://127.0.0.1:${server.address().port}`;
  const pub = await client(); const admin = await client('t_admin'); const rep = await client('t_rep');
  let r;
  r = await admin('POST', '/api/media', form('evil.exe', Buffer.from('MZ....'), 'application/x-msdownload')); assert.strictEqual(r.s, 400); assert.match(r.j.errors[0].message, /not allowed/); console.log('ok  reject .exe');
  r = await admin('POST', '/api/media', form('fake.png', Buffer.from('<?php echo 1; ?>padpadpadpad'), 'image/png')); assert.strictEqual(r.s, 400); assert.match(r.j.errors[0].message, /does not match/); console.log('ok  reject fake png (content check)');
  r = await admin('POST', '/api/media', form('x.svg', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'), 'image/svg+xml')); assert.strictEqual(r.s, 400); assert.match(r.j.errors[0].message, /unsafe/); console.log('ok  reject scripted svg');
  r = await admin('POST', '/api/media', form('photo.png', PNG, 'image/png', { category: 'news' })); assert.strictEqual(r.s, 201, JSON.stringify(r.j)); const img = r.j.items[0];
  r = await admin('POST', '/api/media', form('Report.pdf', PDF, 'application/pdf', { category: 'documents', visibility: 'private' })); assert.strictEqual(r.s, 201, JSON.stringify(r.j)); const pdf = r.j.items[0];
  r = await admin('POST', '/api/media', form('Form.docx', DOCX, 'application/octet-stream', { category: 'documents' })); assert.strictEqual(r.s, 201, JSON.stringify(r.j)); const docx = r.j.items[0];
  console.log('ok  upload png/pdf/docx into MEDIA_DIR (outside web root)');
  r = await pub('GET', img.url); assert.strictEqual(r.s, 200); assert.strictEqual(r.h.get('content-type'), 'image/png');
  r = await pub('GET', pdf.url); assert.strictEqual(r.s, 401); r = await admin('GET', pdf.url); assert.strictEqual(r.s, 200); console.log('ok  public file served; private blocked for visitors, open to admin');
  r = await admin('GET', '/api/media?q=photo&category=news'); assert.strictEqual(r.j.items.length, 1); console.log('ok  search + category filter');
  r = await rep('GET', '/api/media'); assert.strictEqual(r.s, 200); assert.ok(!r.j.items.some((m) => m.id === pdf.id));
  r = await rep('PATCH', `/api/media/${img.id}`, { category: 'general' }); assert.strictEqual(r.s, 403);
  r = await rep('DELETE', `/api/media/${img.id}`); assert.strictEqual(r.s, 403); console.log('ok  rep: sees public only, cannot edit/delete admin media');
  r = await admin('POST', '/api/content/partners', { name: 'T Partner', logo: img.url }); assert.strictEqual(r.s, 201);
  r = await admin('GET', `/api/media/${img.id}/references`); assert.ok(r.j.references.length >= 1);
  r = await admin('DELETE', `/api/media/${img.id}`); assert.strictEqual(r.s, 409); console.log('ok  delete blocked: used in', r.j.references.length, 'place(s)');
  const f2 = new FormData(); f2.append('file', new Blob([PNG], { type: 'image/png' }), 'new.png');
  r = await admin('POST', `/api/media/${img.id}/replace`, f2); assert.strictEqual(r.s, 200, JSON.stringify(r.j)); console.log('ok  replace; references rewritten:', r.j.rewritten);
  const st = db.prepare("SELECT id FROM media WHERE storage='static' AND source_path LIKE 'images/reps/%' LIMIT 1").get();
  r = await admin('DELETE', `/api/media/${st.id}?force=1`); assert.strictEqual(r.s, 200);
  assert.ok(fs.readdirSync(path.join(__dirname, '..', '..', 'images', 'reps')).length >= 6, 'static files untouched'); console.log('ok  deleting an imported asset never removes the file from disk');
  r = await admin('POST', '/api/content/events', { title: 'T Event' }); const ev = r.j.item;
  r = await admin('POST', `/api/attachments/events/${ev.id}`, { media_id: docx.id, title: 'Registration form' }); assert.strictEqual(r.s, 201);
  r = await admin('POST', `/api/attachments/events/${ev.id}`, { media_id: pdf.id, title: 'Internal' }); assert.strictEqual(r.s, 201);
  r = await pub('GET', `/api/public/attachments/events/${ev.id}`); assert.strictEqual(r.j.items.length, 1); assert.strictEqual(r.j.items[0].title, 'Registration form'); console.log('ok  public lists only public downloadable attachments');
  r = await admin('PUT', '/api/countries/ghana/representative', { userId: repId }); assert.strictEqual(r.s, 200);
  assert.strictEqual(db.prepare('SELECT country_id v FROM users WHERE id=?').get(repId).v, 'ghana');
  await admin('PUT', '/api/countries/kenya/representative', { userId: repId });
  assert.strictEqual(db.prepare("SELECT rep_user_id v FROM countries WHERE id='ghana'").get().v, null);
  assert.strictEqual(db.prepare('SELECT country_id v FROM users WHERE id=?').get(repId).v, 'kenya');
  await admin('PUT', '/api/countries/kenya/representative', { userId: rep2 });
  assert.strictEqual(db.prepare('SELECT country_id v FROM users WHERE id=?').get(repId).v, null);
  assert.strictEqual(db.prepare('SELECT country_id v FROM users WHERE id=?').get(rep2).v, 'kenya'); console.log('ok  users.country_id <-> countries.rep_user_id synced on assign/reassign');
  r = await admin('PUT', '/api/countries/kenya/representative', { userId: adminId }); assert.strictEqual(r.s, 400);
  await admin('PUT', '/api/countries/ghana/representative', { userId: repId }); const rep3 = await client('t_rep');
  r = await rep3('PUT', '/api/countries/kenya', { city: 'X' }); assert.strictEqual(r.s, 403);
  r = await rep3('PUT', '/api/countries/ghana', { city: 'Accra', rep_bio: 'Bio', rep_user_id: adminId, published: 0 }); assert.strictEqual(r.s, 200, JSON.stringify(r.j));
  const g = db.prepare("SELECT * FROM countries WHERE id='ghana'").get();
  assert.strictEqual(g.rep_bio, 'Bio'); assert.strictEqual(g.published, 1); assert.strictEqual(g.rep_user_id, repId); console.log('ok  rep edits own country only; cannot self-assign/unpublish');
  r = await pub('GET', '/api/public/countries'); assert.strictEqual(r.j.items.length, 6);
  r = await pub('GET', '/api/public/hero_slides'); assert.ok(r.j.items.length > 0);
  r = await pub('GET', '/api/public/partners'); assert.ok(r.j.items.length > 0); console.log('ok  public countries/slides/partners');
  r = await pub('POST', '/api/upload'); assert.ok([403, 404].includes(r.s)); console.log('ok  legacy open /api/upload removed');
  // Public supplier enquiries are routed into WGIH's private coordination inbox.
  r = await pub('POST', '/api/applications', {
    name: 'WGIH Test Lead',
    email: 'lead@example.test',
    org: 'Test Organisation',
    message: 'Company: STAR.VISION\\nArea of interest: Satellite imagery\\nEnquiry type: Technical consultation\\nProject brief: Test request for the enquiry workflow.',
    refType: 'company',
    refId: 'star-vision'
  });
  assert.strictEqual(r.s, 201, JSON.stringify(r.j));
  const inquiryId = r.j.id;
  assert.ok(inquiryId);
  assert.strictEqual(db.prepare("SELECT COUNT(*) n FROM applications WHERE id=? AND kind='partner_inquiry'").get(inquiryId).n, 1);

  r = await pub('GET', '/api/applications');
  assert.strictEqual(r.s, 401, 'public users must not read the WGIH enquiry inbox');
  r = await rep('GET', '/api/applications');
  assert.strictEqual(r.s, 403, 'country representatives must not read the central partner enquiry inbox');

  r = await admin('GET', '/api/applications');
  assert.strictEqual(r.s, 200, JSON.stringify(r.j));
  assert.ok(r.j.items.some(item => item.id === inquiryId && item.ref_id === 'star-vision'));

  r = await admin('PATCH', '/api/applications/' + inquiryId + '/handled', { handled: 1 });
  assert.strictEqual(r.s, 200, JSON.stringify(r.j));
  assert.strictEqual(db.prepare('SELECT handled FROM applications WHERE id=?').get(inquiryId).handled, 1);

  r = await pub('POST', '/api/applications', {
    name: 'X',
    email: 'not-an-email',
    message: 'This should be rejected as an invalid email address.',
    refType: 'company',
    refId: 'star-vision'
  });
  assert.strictEqual(r.s, 400);
  console.log('ok  public STAR.VISION enquiry is stored, private to admins, and can be marked handled');

  console.log('\nALL CMS SMOKE TESTS PASSED'); server.close(); process.exit(0);
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
