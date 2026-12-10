'use strict';

/**
 * Homepage CMS import (idempotent, additive, runs ONCE per database via schema_migrations).
 *
 * The public homepage used to be hand-written HTML. To make it database-driven WITHOUT
 * changing what visitors see, this imports the content that is currently hard-coded in
 * index.html into the CMS tables — but only things that are missing, never overwriting or
 * deleting anything an administrator created or edited:
 *   - hero slides   : matched by image path; fills only EMPTY button/markup fields
 *   - companies     : featured logos matched by name; logo/featured set only where empty
 *   - gallery       : the six static photos, only if the gallery table is completely empty
 *   - partners      : static logos missing from the partners table
 *   - sections      : adds `services` + `network`, and aligns an UNTOUCHED seed order with the
 *                     real page layout (a customised order is only extended, never reordered)
 * After the marker is written an administrator's deletions are never undone.
 */

const NAME = 'homepage-import-v1';
const norm = (p) => String(p || '').trim().replace(/^\/+/, '').toLowerCase();

const SLIDES = [
  { image: 'images/git4nhdm-2026-poster.jpg', plain: 'GiT4NHDM 2026', heading: 'GiT4NHDM {{2026}}',
    subheading: '10–11 December 2026 • Shaoxing, China • Hybrid Event',
    primary_label: 'Conference Details', primary_href: 'git4nhdm-2026.html',
    secondary_label: 'Program', secondary_href: 'images/documents/Program-Final.pdf' },
  { image: 'images/hero-satellite.jpg', plain: 'Global Geospatial for a Smarter World', heading: 'Global Geospatial\nfor a {{Smarter World}}',
    subheading: 'Innovation • Cooperation • Shared Prosperity',
    primary_label: 'Explore Our Solutions', primary_href: 'solutions.html' },
];
const COMPANIES = [['Huawei', 'huawei'], ['DJI', 'dji'], ['CATL', 'catl'], ['BYD', 'byd'], ['ZTE', 'zte'], ['Baidu', 'baidu'], ['SINOMACH', 'sinomach'], ['ARY', 'ary']];
const PARTNERS = [['ESA', 'esa'], ['Airbus', 'airbus'], ['Alibaba', 'alibaba'], ['Tencent', 'tencent'], ['Google', 'google']];
const SEED_ORDER = { hero: 1, announcements: 2, news: 3, events: 4, companies: 5, investors: 6, programs: 7, opportunities: 8, gallery: 9, partners: 10 };
const LAYOUT = ['hero', 'announcements', 'news', 'services', 'network', 'companies', 'programs', 'events', 'gallery', 'partners', 'investors', 'opportunities'];
const TITLES = { services: 'Core Services', network: 'Global Network' };

function has(db, table) { return !!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(table); }
function cols(db, t) { return new Set(db.prepare(`PRAGMA table_info(${t})`).all().map((c) => c.name)); }

function importSections(db) {
  const rows = db.prepare('SELECT section_key k, display_order o FROM homepage_sections ORDER BY display_order, id').all();
  const byKey = Object.fromEntries(rows.map((r) => [r.k, r.o]));
  const untouched = Object.keys(SEED_ORDER).every((k) => byKey[k] === SEED_ORDER[k]) && rows.length === Object.keys(SEED_ORDER).length;
  const ins = db.prepare('INSERT OR IGNORE INTO homepage_sections (section_key, title, visible, display_order) VALUES (?, ?, 1, ?)');
  const setOrder = db.prepare('UPDATE homepage_sections SET display_order = ? WHERE section_key = ?');
  if (untouched) {
    LAYOUT.forEach((k, i) => { ins.run(k, TITLES[k] || k, i + 1); setOrder.run(i + 1, k); });
    return 'layout aligned';
  }
  const order = rows.map((r) => r.k);
  const after = (k, ref) => { if (order.includes(k)) return; const idx = Math.max(-1, ...ref.map((r) => order.indexOf(r))) + 1; order.splice(idx, 0, k); };
  after('services', ['hero', 'news', 'announcements']);
  const firstFeatured = Math.min(...['companies', 'programs'].map((r) => (order.indexOf(r) < 0 ? 1e9 : order.indexOf(r))));
  if (!order.includes('network')) order.splice(firstFeatured === 1e9 ? order.length : firstFeatured, 0, 'network');
  order.forEach((k, i) => { ins.run(k, TITLES[k] || k, i + 1); setOrder.run(i + 1, k); });
  return 'extended';
}

function importSlides(db) {
  if (!has(db, 'hero_slides')) return 0;
  const rows = db.prepare('SELECT * FROM hero_slides').all();
  let n = 0;
  SLIDES.forEach((s, i) => {
    const hit = rows.find((r) => norm(r.image) === norm(s.image));
    if (hit) {
      const sets = {};
      if (!hit.secondary_label && !hit.secondary_href && s.secondary_label) { sets.secondary_label = s.secondary_label; sets.secondary_href = s.secondary_href; }
      if (String(hit.heading || '').trim().toLowerCase() === s.plain.toLowerCase()) sets.heading = s.heading; // adds highlight/line-break markup only
      if (Object.keys(sets).length) { db.prepare(`UPDATE hero_slides SET ${Object.keys(sets).map((k) => k + '=@' + k).join(',')}, updated_at=datetime('now') WHERE id=@id`).run({ ...sets, id: hit.id }); n++; }
    } else {
      const max = db.prepare('SELECT COALESCE(MAX(display_order),0) m FROM hero_slides').get().m;
      db.prepare(`INSERT INTO hero_slides (image, heading, subheading, primary_label, primary_href, secondary_label, secondary_href, published, display_order)
        VALUES (@image,@heading,@subheading,@primary_label,@primary_href,@secondary_label,@secondary_href,1,@o)`)
        .run({ secondary_label: null, secondary_href: null, ...s, o: max + 1 + i });
      n++;
    }
  });
  return n;
}

function slugFor(db, base) {
  let s = base.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'company'; let i = 1; const root = s;
  while (db.prepare('SELECT 1 FROM companies WHERE id=?').get(s)) s = `${root}-${++i}`;
  return s;
}
function importCompanies(db, mediaPaths) {
  if (!has(db, 'companies')) return 0;
  const c = cols(db, 'companies'); if (!c.has('logo') || !c.has('featured')) return 0;
  let n = 0;
  COMPANIES.forEach(([name, key], i) => {
    const logo = `images/${key}-logo.svg`; if (!mediaPaths.has(logo)) return; // never reference a file that does not exist
    const row = db.prepare('SELECT * FROM companies WHERE lower(name)=lower(?)').get(name);
    if (row) {
      db.prepare("UPDATE companies SET logo = COALESCE(NULLIF(logo,''), ?), featured = 1 WHERE id = ?").run(logo, row.id); n++;
    } else {
      db.prepare(`INSERT INTO companies (id, name, logo, featured, published, approval_status, display_order) VALUES (?,?,?,1,1,'approved',?)`)
        .run(slugFor(db, name), name, logo, 1000 + i); n++;
    }
  });
  return n;
}

function importGallery(db) {
  if (!has(db, 'galleries') || db.prepare('SELECT COUNT(*) n FROM galleries').get().n > 0) return 0;
  const st = db.prepare("INSERT INTO galleries (title, image, published, display_order, kind) VALUES (?,?,1,?,'image')");
  for (let i = 1; i <= 6; i++) st.run(`Gallery photo ${i}`, `images/gallery-${i}.jpg`, i);
  return 6;
}

function importPartners(db, mediaPaths) {
  if (!has(db, 'partners')) return 0;
  const existing = new Set(db.prepare('SELECT logo FROM partners').all().map((r) => norm(r.logo)));
  let n = 0;
  PARTNERS.forEach(([name, key], i) => {
    const logo = `images/partner-${key}.svg`;
    if (existing.has(norm(logo)) || !mediaPaths.has(logo)) return;
    db.prepare('INSERT INTO partners (name, logo, published, display_order) VALUES (?,?,1,?)').run(name, logo, i + 1); n++;
  });
  return n;
}

// The news/events cards currently hard-coded on the live homepage (text copied verbatim from index.html), so the
// homepage looks identical once it is database-driven and the administrator can edit/delete/reorder them.
const NEWS = [
  { id: 'home-news-1', title: 'International Geospatial Conference Opens in Beijing', date: 'Dec 10 2025', image: 'images/news-1.jpg' },
  { id: 'home-news-2', title: 'New Satellite Ground Station Commissioned', date: 'Nov 10 2025', image: 'images/news-2.jpg' },
  { id: 'home-news-3', title: 'Global Partners Explore New Opportunities', date: 'Nov 08 2025', image: 'images/news-3.jpg' },
];
const EVENTS = [
  { id: 'home-event-1', title: 'WGIH 2026 International Summit', date: 'NOW\nDEC 22 - 25\n2025', where_text: 'Beijing, China', image: 'images/event-1.jpg' },
  { id: 'home-event-2', title: 'Regional Geospatial Forum', date: 'JAN\n15 - 17\n2026', where_text: 'Singapore', image: 'images/event-2.jpg' },
  { id: 'home-event-3', title: 'Tech Innovation Conference', date: 'FEB\n10 - 12\n2026', where_text: 'Dubai, UAE', image: 'images/event-3.jpg' },
];
function importNewsEvents(db, mediaPaths) {
  let n = 0;
  if (has(db, 'articles') && db.prepare('SELECT COUNT(*) n FROM articles').get().n === 0) {
    NEWS.forEach((a, i) => { if (!mediaPaths.has(a.image)) return;
      db.prepare("INSERT OR IGNORE INTO articles (id, title, date, image, link, published, approval_status, display_order) VALUES (?,?,?,?,?,1,'approved',?)").run(a.id, a.title, a.date, a.image, 'news.html', i + 1); n++; });
  }
  if (has(db, 'events') && db.prepare('SELECT COUNT(*) n FROM events').get().n === 0) {
    EVENTS.forEach((e, i) => { if (!mediaPaths.has(e.image)) return;
      db.prepare("INSERT OR IGNORE INTO events (id, title, date, where_text, image, link, published, approval_status, display_order) VALUES (?,?,?,?,?,?,1,'approved',?)").run(e.id, e.title, e.date, e.where_text, e.image, 'news.html#events', i + 1); n++; });
  }
  return n;
}

function migrateHomepage(db) {
  db.exec("CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY, applied_at TEXT NOT NULL DEFAULT (datetime('now')))");
  if (db.prepare('SELECT 1 FROM schema_migrations WHERE name=?').get(NAME)) return;
  const mediaPaths = new Set(db.prepare("SELECT source_path p FROM media WHERE source_path IS NOT NULL").all().map((r) => r.p));
  if (!mediaPaths.size) { console.warn('[migrate-homepage] media library is empty (static site not found) — import deferred to next run.'); return; }
  const out = db.transaction(() => ({
    sections: importSections(db), slides: importSlides(db), companies: importCompanies(db, mediaPaths),
    gallery: importGallery(db), partners: importPartners(db, mediaPaths), newsEvents: importNewsEvents(db, mediaPaths),
  }))();
  db.prepare('INSERT OR IGNORE INTO schema_migrations (name) VALUES (?)').run(NAME);
  console.log('[migrate-homepage]', JSON.stringify(out));
}

module.exports = migrateHomepage;
if (require.main === module) migrateHomepage(require('./index'));
