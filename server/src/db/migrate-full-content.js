'use strict';

/**
 * Full content importer - idempotent, additive, non-destructive.
 * Imports all existing WGIH website content from static files and HTML.
 * Never deletes or overwrites admin-created content.
 * Safe to run multiple times.
 */

const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');

const NAME = 'full-content-import-v1';
const CONTENT_ROOT = path.join(__dirname, '..', '..', '..');
const STATIC_ROOT = path.join(CONTENT_ROOT, 'images');

const TYPES = {
  jpg: { mime: 'image/jpeg', category: 'images' },
  jpeg: { mime: 'image/jpeg', category: 'images' },
  png: { mime: 'image/png', category: 'images' },
  gif: { mime: 'image/gif', category: 'images' },
  svg: { mime: 'image/svg+xml', category: 'logos' },
  webp: { mime: 'image/webp', category: 'images' },
  pdf: { mime: 'application/pdf', category: 'documents' },
  doc: { mime: 'application/msword', category: 'documents' },
  docx: { mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', category: 'documents' },
  mp4: { mime: 'video/mp4', category: 'videos' },
  webm: { mime: 'video/webm', category: 'videos' }
};

const SKIP_DIRS = new Set(['node_modules', '.git', '.github', 'server', 'workspace', 'uploads', 'data', 'backups']);
const SCAN_EXT = new Set(Object.keys(TYPES));

function slugFor(db, base, table, idCol = 'id') {
  let s = base.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'item';
  let i = 1; const root = s;
  while (db.prepare(`SELECT 1 FROM ${table} WHERE ${idCol}=?`).get(s)) s = `${root}-${++i}`;
  return s;
}

function has(db, table) {
  return !!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(table);
}

function cols(db, t) {
  return new Set(db.prepare(`PRAGMA table_info(${t})`).all().map((c) => c.name));
}

function getOrCreateUser(db, username, email, role, countryId) {
  const existing = db.prepare('SELECT * FROM users WHERE username=?').get(username);
  if (existing) return existing.id;
  // Use a deterministic password hash for imported country reps
  const bcrypt = require('bcryptjs');
  const hash = bcrypt.hashSync(`${username}-imported-2024`, 10);
  return db.prepare(
    'INSERT INTO users (username, email, password, role_id, country_id, status) VALUES (?,?,?,?,?,?)'
  ).run(username, email, hash, role, countryId || null, 'active').lastInsertRowid;
}

function walk(root, out) {
  for (const e of fs.readdirSync(root, { withFileTypes: true })) {
    if (e.name.startsWith('.')) continue;
    const full = path.join(root, e.name);
    if (e.isDirectory()) { if (!SKIP_DIRS.has(e.name)) walk(full, out); }
    else if (SCAN_EXT.has(e.name.split('.').pop().toLowerCase())) {
      out.push({ path: path.relative(root, full).split(path.sep).join('/'), size: fs.statSync(full).size });
    }
  }
}

function importAssets(db) {
  if (!has(db, 'media')) return 0;
  const files = [];
  walk(STATIC_ROOT, files);
  const ins = db.prepare(
    `INSERT OR IGNORE INTO media (original_name, stored_name, storage, mime, ext, size, category, visibility, source_path, public_url)
     VALUES (?,?,?,?,?,?,?,?,?,?)`
  );
  let added = 0;
  for (const f of files) {
    const ext = f.path.split('.').pop().toLowerCase();
    const info = TYPES[ext];
    if (!info) continue;
    added += ins.run(
      path.basename(f.path),
      f.path,
      'static',
      info.mime,
      ext,
      f.size,
      info.category,
      'public',
      f.path,
      '/' + f.path
    ).changes;
  }
  console.log(`[migrate-full-content] assets scanned=${files.length} newly imported=${added}`);
  return added;
}

function importSolutions(db) {
  if (!has(db, 'solutions') || db.prepare('SELECT COUNT(*) n FROM solutions').get().n > 0) return 0;
  const sols = [
    { id: 'satellite', title: 'Satellite & Remote Sensing', group_key: 'service', sector: 'Earth observation',
      image: 'images/hero-satellite.jpg', icon: 'fa-satellite', tagline: 'See the world from space.',
      problem: 'Space imagery shows change that is hard to see on the ground.',
      workflow: JSON.stringify(['Choose the satellite or flight plan.', 'Download or order imagery.', 'Analyze change over time.', 'Apply the picture to decisions.']),
      data: JSON.stringify(['Optical imagery', 'Radar', 'Thermal', 'Elevation']),
      software: JSON.stringify(['Image processing', 'Change detection', 'Fusion']),
      hardware: JSON.stringify(['Processing workstations', 'Archive storage']),
      outputs: JSON.stringify(['Change maps', 'Hotspot briefs', 'Trend charts']),
      benefits: JSON.stringify(['Repeatable observation', 'Wide area cover', 'Historical record']),
      implementation: 'Start with one priority area and one satellite.' },
    { id: 'surveying', title: 'GIS & Mapping Services', group_key: 'service', sector: 'Surveying & Mapping',
      image: 'https://images.unsplash.com/photo-1524661135-423995f22d0b?auto=format&fit=crop&w=700&q=80',
      icon: 'fa-map', tagline: 'Build the base map.',
      problem: 'Without a trusted base map, every project starts from scratch.',
      workflow: JSON.stringify(['Plan the survey scope.', 'Collect field data.', 'Process into a spatial database.', 'Publish web and offline views.']),
      data: JSON.stringify(['Field observations', 'Control points', 'Imagery', 'Boundaries']),
      software: JSON.stringify(['GIS software', 'Web mapping', 'Field apps']),
      hardware: JSON.stringify(['Survey GNSS', 'Total stations', 'Field tablets']),
      outputs: JSON.stringify(['Vector base map', 'Raster background', 'Web tile service']),
      benefits: JSON.stringify(['Shared reference', 'Faster projects', 'Better decisions']),
      implementation: 'Fits roads, plants, housing and other civil works.' },
    { id: 'disaster', title: 'Disaster Monitoring', group_key: 'solution', sector: 'Disaster Management',
      image: 'images/gallery-1.jpg', icon: 'fa-triangle-exclamation', tagline: 'Watch hazards. Warn early. Prepare fast.',
      problem: 'Floods, landslides and earthquakes are hard to predict and even harder to respond to without real-time geographic data.',
      workflow: JSON.stringify(['Establish hazard baselines.', 'Set up monitoring.', 'Alert on anomalies.', 'Support evacuation and recovery.']),
      data: JSON.stringify(['Rainfall and river data', 'Satellite change', 'Terrain models', 'Community locations']),
      software: JSON.stringify(['Hazard modelling', 'Dashboard alerts', 'Mobile alerts']),
      hardware: JSON.stringify(['Weather stations', 'River gauges', 'Satellite ground station', 'Communication network']),
      outputs: JSON.stringify(['Risk maps', 'Early warnings', 'Evacuation routes', 'Recovery briefs']),
      benefits: JSON.stringify(['Time to prepare', 'Targeted response', 'Faster recovery', 'Lives saved']),
      implementation: 'A basin or coastal zone is a natural pilot.' },
    { id: 'agriculture', title: 'Smart Agriculture', group_key: 'solution', sector: 'Agriculture & Food Security',
      image: 'https://images.unsplash.com/photo-1625246333195-78d9c38ad449?auto=format&fit=crop&w=700&q=80',
      icon: 'fa-wheat', tagline: 'Grow better harvests on less land.',
      problem: 'Without a field-scale picture, farmers apply uniform treatments to fields that vary, wasting inputs and harming the environment.',
      workflow: JSON.stringify(['Map the field context.', 'Collect seasonal observations.', 'Advise on zone-by-zone treatment.', 'Track outcomes.']),
      data: JSON.stringify(['Field imagery', 'Soil maps', 'Weather', 'Crop calendar']),
      software: JSON.stringify(['Prescription mapping', 'Mobile advice', 'Yield prediction']),
      hardware: JSON.stringify(['Drones', 'Field sensors', 'Application equipment']),
      outputs: JSON.stringify(['Treatment maps', 'SMS advice', 'Yield forecasts']),
      benefits: JSON.stringify(['Higher yields', 'Lower costs', 'Better environment']),
      implementation: 'Start with one cooperative or smallholder group.' },
    { id: 'mining', title: 'Mining & Resources', group_key: 'solution', sector: 'Natural Resources',
      image: 'https://images.unsplash.com/photo-1578662996442-48f60103fc96?auto=format&fit=crop&w=700&q=80',
      icon: 'fa-mountain', tagline: 'Explore smarter. Mine safer. Restore right.',
      problem: 'Mining operations lack shared maps of geology, infrastructure, communities and environmental baselines.',
      workflow: JSON.stringify(['Map the landscape context.', 'Show heritage and community.', 'Monitor pit and waste.', 'Plan restoration.']),
      data: JSON.stringify(['Geological surveys', 'Satellite time series', 'Community data', 'Topographic models']),
      software: JSON.stringify(['Mineral exploration GIS', 'Change detection', 'Restoration design']),
      hardware: JSON.stringify(['Survey equipment', 'Drones', 'Lab analysis']),
      outputs: JSON.stringify(['Geological maps', 'Conflict briefs', 'Restoration plans']),
      benefits: JSON.stringify(['Faster permitting', 'Lower conflict', 'Planned restoration']),
      implementation: 'Works with exploration or production phase.' }
  ];
  const ins = db.prepare(
    `INSERT INTO solutions (id, title, group_key, sector, image, icon, tagline, problem, workflow, data, software, hardware, outputs, benefits, implementation, display_order, published, approval_status)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,1,'approved')`
  );
  sols.forEach((s, i) => ins.run(s.id, s.title, s.group_key, s.sector, s.image, s.icon, s.tagline, s.problem, s.workflow, s.data, s.software, s.hardware, s.outputs, s.benefits, s.implementation, i + 1));
  console.log(`[migrate-full-content] solutions imported=${sols.length}`);
  return sols.length;
}

function importCompanies(db) {
  if (!has(db, 'companies') || db.prepare('SELECT COUNT(*) n FROM companies').get().n > 0) return 0;
  const logos = {
    byd: 'images/byd-logo.svg', sany: 'images/sany-logo.png', huawei: 'images/huawei-logo.svg',
    zte: 'images/zte-logo.svg', baidu: 'images/baidu-logo.svg', catl: 'images/catl-logo.svg',
    dji: 'images/dji-logo.svg', sinomach: 'images/sinomach-logo.svg', ary: 'images/ary-logo.svg'
  };
  const comps = [
    { id: 'byd', name: 'BYD', line: 'EV Cars & Batteries', category: 'Electric Vehicles', category_id: 'ev',
      country: 'China', iso: 'cn', flag: '🇨🇳', image: 'images/car.jpg', intro: 'EV manufacturer and battery supplier.',
      capacity: 'Passenger EVs, commercial vehicles and battery packs.',
      contact_person: 'Export desk', contact_phone: '+86 755 0000 1100', contact_email: 'export@byd.com',
      contact_wechat: 'byd-export', contact_address: 'Shenzhen, China', logo: logos.byd, featured: 1 },
    { id: 'sany', name: 'SANY', line: 'Construction Machinery', category: 'Construction Machinery', category_id: 'construction',
      country: 'China', iso: 'cn', flag: '🇨🇳', image: 'images/machine.jpg', intro: 'Heavy equipment manufacturer.',
      capacity: 'Excavators, cranes, concrete machinery and road equipment.',
      contact_person: 'Channel manager', contact_phone: '+86 731 0000 2200', contact_email: 'channel@sany.com',
      contact_wechat: 'sany-channel', contact_address: 'Changsha, China', logo: logos.sany, featured: 1 },
    { id: 'huawei', name: 'HUAWEI', line: 'ICT & Smart Devices', category: 'Telecommunications', category_id: 'telecom',
      country: 'China', iso: 'cn', flag: '🇨🇳', image: 'images/tower.jpg', intro: 'ICT infrastructure and smart devices.',
      capacity: 'Network equipment, enterprise connectivity and device ecosystems.',
      contact_person: 'Cooperation desk', contact_phone: '+86 755 0000 3300', contact_email: 'ict@huawei.com',
      contact_wechat: 'ict-huawei', contact_address: 'Shenzhen, China', logo: logos.huawei, featured: 1 },
    { id: 'zte', name: 'ZTE', line: 'Telecommunications', category: 'Telecommunications', category_id: 'telecom',
      country: 'China', iso: 'cn', flag: '🇨🇳', image: 'images/tower.jpg', intro: 'Global ICT solutions provider.',
      capacity: 'Carrier networks, enterprise solutions and smart devices.',
      contact_person: 'Business dev', contact_phone: '+86 755 0000 4400', contact_email: 'biz@zte.com',
      contact_wechat: 'zte-biz', contact_address: 'Shenzhen, China', logo: logos.zte, featured: 1 },
    { id: 'baidu', name: 'Baidu', line: 'AI & Cloud', category: 'Technology', category_id: 'ai',
      country: 'China', iso: 'cn', flag: '🇨🇳', image: 'images/server.jpg', intro: 'AI leader and cloud provider.',
      capacity: 'PaddlePaddle, cloud infrastructure and AI services.',
      contact_person: 'Partnerships', contact_phone: '+86 10 0000 5500', contact_email: 'partner@baidu.com',
      contact_wechat: 'baidu-partner', contact_address: 'Beijing, China', logo: logos.baidu, featured: 1 },
    { id: 'catl', name: 'CATL', line: 'Battery Technology', category: 'Energy', category_id: 'batteries',
      country: 'China', iso: 'cn', flag: '🇨🇳', image: 'images/battery.jpg', intro: 'Global battery leader.',
      capacity: 'EV batteries, energy storage systems.',
      contact_person: 'Global sales', contact_phone: '+86 755 0000 6600', contact_email: 'sales@catl.com',
      contact_wechat: 'catl-sales', contact_address: 'Ningde, China', logo: logos.catl, featured: 1 },
    { id: 'dji', name: 'DJI', line: 'Drones & Imaging', category: 'Aerospace', category_id: 'drones',
      country: 'China', iso: 'cn', flag: '🇨🇳', image: 'images/drone.jpg', intro: 'Drone and camera technology.',
      capacity: 'Consumer and professional drones, gimbals and cameras.',
      contact_person: 'Enterprise sales', contact_phone: '+86 755 0000 7700', contact_email: 'enterprise@dji.com',
      contact_wechat: 'dji-enterprise', contact_address: 'Shenzhen, China', logo: logos.dji, featured: 1 },
    { id: 'sinomach', name: 'SINOMACH', line: 'Engineering & Equipment', category: 'Engineering', category_id: 'engineering',
      country: 'China', iso: 'cn', flag: '🇨🇳', image: 'images/factory.jpg', intro: 'International engineering contractor.',
      capacity: 'Power plants, infrastructure and industrial facilities.',
      contact_person: 'Overseas business', contact_phone: '+86 10 0000 8800', contact_email: 'overseas@sinomach.com',
      contact_wechat: 'sinomach-ob', contact_address: 'Beijing, China', logo: logos.sinomach, featured: 1 },
    { id: 'ary', name: 'ARY Group', line: 'Trading & Logistics', category: 'Trade', category_id: 'trading',
      country: 'China', iso: 'cn', flag: '🇨🇳', image: 'images/warehouse.jpg', intro: 'Trade and logistics services.',
      capacity: 'Import/export, warehousing and supply chain.',
      contact_person: 'Logistics', contact_phone: '+86 755 0000 9900', contact_email: 'logistics@arygroup.com',
      contact_wechat: 'ary-logistics', contact_address: 'Shenzhen, China', logo: logos.ary, featured: 1 }
  ];
  const ins = db.prepare(
    `INSERT INTO companies (id, name, line, category, category_id, country, iso, flag, image, intro, capacity,
     contact_person, contact_phone, contact_email, contact_wechat, contact_address, logo, featured, published, approval_status, display_order)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,1,'approved',?)`
  );
  comps.forEach((c, i) => ins.run(c.id, c.name, c.line, c.category, c.category_id, c.country, c.iso, c.flag, c.image, c.intro, c.capacity,
    c.contact_person, c.contact_phone, c.contact_email, c.contact_wechat, c.contact_address, c.logo, c.featured, i + 1));
  console.log(`[migrate-full-content] companies imported=${comps.length}`);
  return comps.length;
}

function importInvestors(db) {
  if (!has(db, 'investors') || db.prepare('SELECT COUNT(*) n FROM investors').get().n > 0) return 0;
  const invs = [
    { id: 'inv-renewables', name: 'China Renewable Energy Group', headline: 'Chinese capital seeking solar & battery-storage partners in Africa',
      country: 'China', photo: 'https://images.unsplash.com/photo-1560250097-0b93528c311a?auto=format&fit=crop&w=500&q=80',
      background: 'Chinese private energy-investment group exploring a manufacturing footprint in Africa.',
      budget_range: 'US$5M – 20M' },
    { id: 'inv-agritech', name: 'China AgriTech Partners', headline: 'Chinese fund looking for agri-machinery joint ventures in Africa & Asia',
      country: 'China', photo: 'https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?auto=format&fit=crop&w=500&q=80',
      background: 'Chinese agritech fund with export-manufacturing experience.',
      budget_range: 'US$2M – 8M' },
    { id: 'inv-ai', name: 'AI & Data Center Investors', headline: 'Investors seeking data center and AI infrastructure opportunities',
      country: 'China', photo: 'https://images.unsplash.com/photo-1551288049-bebda4e38f71?auto=format&fit=crop&w=500&q=80',
      background: 'Chinese institutional investors targeting technology infrastructure.',
      budget_range: 'US$10M – 50M' }
  ];
  const ins = db.prepare(
    `INSERT INTO investors (id, name, headline, country, photo, background, budget_range, display_order, published)
     VALUES (?,?,?,?,?,?,?,?,1)`
  );
  invs.forEach((inv, i) => ins.run(inv.id, inv.name, inv.headline, inv.country, inv.photo, inv.background, inv.budget_range, i + 1));
  console.log(`[migrate-full-content] investors imported=${invs.length}`);
  return invs.length;
}

function importEvents(db) {
  if (!has(db, 'events') || db.prepare('SELECT COUNT(*) n FROM events').get().n > 0) return 0;
  const evts = [
    { id: 'summit-2026', title: 'Global Space & Geospatial Summit', date: 'Dec 15–18, 2025',
      where_text: 'Beijing, China', status: 'Upcoming', image: 'images/event-1.jpg',
      summary: 'Flagship gathering for space applications and geospatial cooperation.',
      link: 'news.html#events' },
    { id: 'forum-singapore', title: 'Regional Geospatial Forum', date: 'Jan 15–17, 2026',
      where_text: 'Singapore', status: 'Upcoming', image: 'images/event-2.jpg',
      summary: 'Regional forum on cities, ports and shared data.',
      link: 'news.html#events' },
    { id: 'dubai-tech', title: 'Tech Innovation Conference', date: 'Feb 10–12, 2026',
      where_text: 'Dubai, UAE', status: 'Upcoming', image: 'images/event-3.jpg',
      summary: 'Industry conference linking energy, construction and geospatial tools.',
      link: 'news.html#events' },
    { id: 'wuhan-2026', title: 'International Master\'s Program Info Session', date: 'Mar 05, 2026',
      where_text: 'Wuhan University, China', status: 'Upcoming', image: 'images/campus.jpg',
      summary: 'Information session for the Geospatial Science master\'s program.',
      link: 'academy.html' },
    { id: 'beijing-bootcamp', title: 'GIS Fundamentals Bootcamp', date: 'Apr 10–21, 2026',
      where_text: 'Beijing, China', status: 'Upcoming', image: 'images/training-image.jpg',
      summary: 'Two-week intensive training for mapping professionals.',
      link: 'academy.html' }
  ];
  const ins = db.prepare(
    `INSERT INTO events (id, title, date, where_text, status, image, summary, link, display_order, published, approval_status)
     VALUES (?,?,?,?,?,?,?,?,1,'approved')`
  );
  evts.forEach((e, i) => ins.run(e.id, e.title, e.date, e.where_text, e.status, e.image, e.summary, e.link, i + 1));
  console.log(`[migrate-full-content] events imported=${evts.length}`);
  return evts.length;
}

function importArticles(db) {
  if (!has(db, 'articles') || db.prepare('SELECT COUNT(*) n FROM articles').get().n > 0) return 0;
  const arts = [
    { id: 'beijing-conference', title: 'International Geospatial Conference Opens in Beijing', headline: 'Global leaders gather in Beijing',
      cat: 'International Cooperation', date: 'Nov 12, 2025', image: 'images/news-1.jpg',
      body: 'Delegates from over 30 countries convened to discuss geospatial collaboration. The conference featured exhibitions, technical sessions, and bilateral meetings.',
      link: 'news.html' },
    { id: 'ground-station', title: 'New Satellite Ground Station Commissioned', headline: 'Enhanced data reception capabilities',
      cat: 'Space and Satellite News', date: 'Nov 10, 2025', image: 'images/news-2.jpg',
      body: 'A new ground station has been commissioned to receive earth-observation data. The facility improves data latency and coverage.',
      link: 'news.html' },
    { id: 'addis-demo', title: 'ETRSS-1 Ground Station Test in Addis Ababa', headline: 'Successful test marks milestone for Ethiopia office',
      cat: 'Country Office Activities', date: 'Nov 08, 2025', image: 'images/news-3.jpg',
      body: 'Ethiopia office conducted successful tests of the ETRSS-1 ground station equipment.',
      link: 'news.html' },
    { id: 'solar-assembly', title: 'Regional Solar Assembly Concept Finalized', headline: 'Joint venture structure agreed',
      cat: 'Business and Industry News', date: 'Oct 28, 2025', image: 'images/solar.jpg',
      body: 'Partners from China and East Africa finalized the solar assembly joint venture structure.',
      link: 'news.html' },
    { id: 'mineral-mapping', title: 'Mineral Resource Mapping Initiative Launched', headline: 'Support for resource sector development',
      cat: 'Mining & Resources', date: 'Oct 15, 2025', image: 'images/mine.jpg',
      body: 'A new initiative to support mineral resource mapping has been launched with national mapping agencies.',
      link: 'news.html' }
  ];
  const ins = db.prepare(
    `INSERT INTO articles (id, title, headline, cat, date, image, body, link, display_order, published, approval_status)
     VALUES (?,?,?,?,?,?,?,?,1,'approved')`
  );
  arts.forEach((a, i) => ins.run(a.id, a.title, a.headline, a.cat, a.date, a.image, a.body, a.link, i + 1));
  console.log(`[migrate-full-content] articles imported=${arts.length}`);
  return arts.length;
}

function importCountries(db) {
  const profilesPath = path.join(__dirname, 'country-profiles.json');
  const profiles = JSON.parse(fs.readFileSync(profilesPath, 'utf8'));

  if (!has(db, 'countries')) return 0;

  // Count existing countries
  const existingCount = db.prepare('SELECT COUNT(*) n FROM countries').get().n;
  if (existingCount > 0) {
    console.log(`[migrate-full-content] countries already exist (${existingCount}), skipping bulk import`);
    return 0;
  }

  const ins = db.prepare(
    `INSERT INTO countries (id, name, iso, flag, city, intro, blurb, phone, email, hero, display_order, published, status)
     VALUES (?,?,?,?,?,?,?,?,?,?,1,'active')`
  );

  let imported = 0;
  for (const p of profiles) {
    if (!db.prepare('SELECT 1 FROM countries WHERE id=?').get(p.id)) {
      ins.run(p.id, p.name, p.iso, p.flag, p.city, p.intro, p.blurb, p.phone, p.email, p.hero, p.display_order);
      imported++;
    }
  }
  console.log(`[migrate-full-content] countries imported=${imported} (from ${profiles.length} profiles)`);

  // Import representative user accounts for countries
  const repRoleId = db.prepare('SELECT id FROM roles WHERE name=?').get('country_rep').id;
  for (const p of profiles) {
    const country = db.prepare('SELECT * FROM countries WHERE id=?').get(p.id);
    if (country && !country.rep_user_id) {
      const username = `country-${p.id}`;
      const hash = require('bcryptjs').hashSync(`${username}-imported-2024`, 10);
      const userId = db.prepare(
        'INSERT INTO users (username, email, password, role_id, country_id, status) VALUES (?,?,?,?,?,?)'
      ).run(username, p.email, hash, repRoleId, country.id, 'active').lastInsertRowid;
      db.prepare('UPDATE countries SET rep_user_id=? WHERE id=?').run(userId, p.id);
    }
  }

  return imported;
}

function importOpportunities(db) {
  if (!has(db, 'opportunities') || db.prepare('SELECT COUNT(*) n FROM opportunities').get().n > 0) return 0;
  const opps = [
    { title: 'BYD - Country Distributor', role: 'Country distributor', where_text: 'Ethiopia, Kenya, Nigeria',
      need: 'Import, service workshops and parts' },
    { title: 'SANY - Authorized Dealer', role: 'Authorized dealer', where_text: 'East and West Africa',
      need: 'Workshop, technicians and stock' },
    { title: 'Huawei - ICT Solutions Partner', role: 'Solutions partner', where_text: 'Pan-Africa',
      need: 'Network equipment distribution and support' },
    { title: 'CATL - Energy Storage Distributor', role: 'Distributor', where_text: 'East Africa',
      need: 'Battery storage systems distribution' }
  ];
  const ins = db.prepare(
    `INSERT INTO opportunities (title, role, where_text, need, display_order, published)
     VALUES (?,?,?,?,?,1)`
  );
  opps.forEach((o, i) => ins.run(o.title, o.role, o.where_text, o.need, i + 1));
  console.log(`[migrate-full-content] opportunities imported=${opps.length}`);
  return opps.length;
}

function importPrograms(db) {
  if (!has(db, 'programs') || db.prepare('SELECT COUNT(*) n FROM programs').get().n > 0) return 0;
  const progs = [
    { id: 'masters-geospatial', title: 'International Master\'s Program in Geospatial Science',
      summary: 'Comprehensive master\'s program covering GIS, remote sensing and applications.',
      organizer: 'Wuhan University with WGIH coordination', dates: 'Sep 2026 – Aug 2027',
      country: 'China', mode: 'On campus', funding: 'Fully Funded',
      image: 'images/campus.jpg', link: 'academy.html' },
    { id: 'bsc-engineering', title: 'Bachelor\'s Pathway in Geomatics Engineering',
      summary: 'Undergraduate route into surveying and geomatics.',
      organizer: 'Tongji University', dates: 'Sep 2026 – Jul 2030',
      country: 'China', mode: 'On campus', funding: 'Partially Funded',
      image: 'images/grads.jpg', link: 'academy.html' },
    { id: 'phd-remote', title: 'PhD Research in Remote Sensing',
      summary: 'Doctoral seat for master\'s holders at a national research institute.',
      organizer: 'Aerospace Information Research Institute, CAS', dates: '2026 intake',
      country: 'China', mode: 'On campus', funding: 'Fully Funded',
      image: 'images/satellite.jpg', link: 'academy.html' },
    { id: 'gis-short-course', title: 'Short Course in GIS Applications',
      summary: 'Intensive two-week GIS training for professionals.',
      organizer: 'Wuhan University', dates: ' Quarterly sessions',
      country: 'China', mode: 'On campus', funding: 'Self-funded',
      image: 'images/training-image.jpg', link: 'academy.html' }
  ];
  const ins = db.prepare(
    `INSERT INTO programs (id, title, summary, organizer, dates, country, mode, funding, image, link, display_order, published, approval_status)
     VALUES (?,?,?,?,?,?,?,?,?,?,1,'approved')`
  );
  progs.forEach((p, i) => ins.run(p.id, p.title, p.summary, p.organizer, p.dates, p.country, p.mode, p.funding, p.image, p.link, i + 1));
  console.log(`[migrate-full-content] programs imported=${progs.length}`);
  return progs.length;
}

function importUniversities(db) {
  if (!has(db, 'universities') || db.prepare('SELECT COUNT(*) n FROM universities').get().n > 0) return 0;
  const unis = [
    { id: 'wuhan', name: 'Wuhan University', country: 'China', level: 'Master\'s and PhD',
      image: 'images/univ-wuhan.png', intro: 'Leading national laboratory for surveying, mapping and remote sensing.',
      link: 'https://www.wuhan.edu.cn' },
    { id: 'tongji', name: 'Tongji University', country: 'China', level: 'Bachelor\'s and Master\'s',
      image: 'images/univ-tongji.png', intro: 'Established surveying and geo-informatics faculty.',
      link: 'https://www.tongji.edu.cn' },
    { id: 'beihang', name: 'Beihang University (BUAA)', country: 'China', level: 'Master\'s and PhD',
      image: 'images/univ-beihang.png', intro: 'Centre for aerospace engineering and satellite-navigation research.',
      link: 'https://www.buaa.edu.cn' },
    { id: 'peking', name: 'Peking University', country: 'China', level: 'Master\'s and PhD',
      image: 'images/univ-peking.png', intro: 'Strong geography and remote sensing programs.',
      link: 'https://www.pku.edu.cn' },
    { id: 'tsinghua', name: 'Tsinghua University', country: 'China', level: 'Master\'s and PhD',
      image: 'images/univ-tsinghua.png', intro: 'Premier engineering and science university.',
      link: 'https://www.tsinghua.edu.cn' },
    { id: 'air-cas', name: 'Aerospace Information Research Institute', country: 'China', level: 'PhD',
      image: 'images/univ-air-cas.png', intro: 'National research institute for aerospace information.',
      link: 'https://www.air.cas.cn' }
  ];
  const ins = db.prepare(
    `INSERT INTO universities (id, name, country, level, image, intro, link, display_order, published, approval_status)
     VALUES (?,?,?,?,?,?,?,?,1,'approved')`
  );
  unis.forEach((u, i) => ins.run(u.id, u.name, u.country, u.level, u.image, u.intro, u.link, i + 1));
  console.log(`[migrate-full-content] universities imported=${unis.length}`);
  return unis.length;
}

function importVentures(db) {
  if (!has(db, 'ventures') || db.prepare('SELECT COUNT(*) n FROM ventures').get().n > 0) return 0;
  const vents = [
    { id: 'solar-jv', title: 'Regional solar assembly', description: 'Joint venture for renewable energy assembly in East Africa.',
      category: 'Renewable energy', status: 'Concept', image: 'images/solar.jpg' },
    { id: 'gis-lab', title: 'National geospatial lab', description: 'Technology partnership for geospatial services.',
      category: 'Geospatial services', status: 'Early discussion', image: 'images/gisScreen.jpg' },
    { id: 'battery', title: 'Battery storage assembly', description: 'Manufacturing partnership for energy storage.',
      category: 'Energy storage', status: 'Illustrative', image: 'images/evline.jpg' },
    { id: 'data-center', title: 'Regional data center', description: 'Cloud infrastructure partnership.',
      category: 'ICT Infrastructure', status: 'Planning', image: 'images/server.jpg' }
  ];
  const ins = db.prepare(
    `INSERT INTO ventures (id, title, description, category, status, image, display_order, published, approval_status)
     VALUES (?,?,?,?,?,?,?,?,1,'approved')`
  );
  vents.forEach((v, i) => ins.run(v.id, v.title, v.description, v.category, v.status, v.image, i + 1));
  console.log(`[migrate-full-content] ventures imported=${vents.length}`);
  return vents.length;
}

function importPartners(db) {
  if (!has(db, 'partners') || db.prepare('SELECT COUNT(*) n FROM partners').get().n > 0) return 0;
  const parts = [
    { name: 'ESA', logo: 'images/partner-esa.svg', category: 'Space Agency', description: 'European Space Agency collaboration partner.' },
    { name: 'Airbus', logo: 'images/partner-airbus.svg', category: 'Technology', description: 'Satellite imagery and earth observation technology partner.' },
    { name: 'Alibaba', logo: 'images/partner-alibaba.svg', category: 'Technology', description: 'Cloud computing and AI partner.' },
    { name: 'Google', logo: 'images/partner-google.svg', category: 'Technology', description: 'Mapping and geospatial technology partner.' },
    { name: 'Tencent', logo: 'images/partner-tencent.svg', category: 'Technology', description: 'Digital solutions and platform partner.' }
  ];
  const ins = db.prepare(
    `INSERT INTO partners (name, logo, category, description, display_order, published)
     VALUES (?,?,?,?,?,1)`
  );
  parts.forEach((p, i) => ins.run(p.name, p.logo, p.category, p.description, i + 1));
  console.log(`[migrate-full-content] partners imported=${parts.length}`);
  return parts.length;
}

function importGalleries(db) {
  if (!has(db, 'galleries') || db.prepare('SELECT COUNT(*) n FROM galleries').get().n > 0) return 0;
  const galleryImages = ['gallery-1.jpg', 'gallery-2.jpg', 'gallery-3.jpg', 'gallery-4.jpg', 'gallery-5.jpg', 'gallery-6.jpg'];
  const ins = db.prepare(
    `INSERT INTO galleries (title, image, kind, published, display_order)
     VALUES (?,?,?,?,?)`
  );
  galleryImages.forEach((img, i) => ins.run(`Gallery photo ${i + 1}`, `images/${img}`, 'image', 1, i + 1));
  console.log(`[migrate-full-content] gallery items imported=${galleryImages.length}`);
  return galleryImages.length;
}

function importHeroSlides(db) {
  if (!has(db, 'hero_slides') || db.prepare('SELECT COUNT(*) n FROM hero_slides').get().n > 0) return 0;
  const slides = [
    { image: 'images/git4nhdm-2026-poster.jpg', heading: 'GiT4NHDM 2026', subheading: '10–11 December 2026 • Shaoxing, China • Hybrid Event',
      primary_label: 'Conference Details', primary_href: 'git4nhdm-2026.html',
      secondary_label: 'Program', secondary_href: 'images/documents/Program-Final.pdf' },
    { image: 'images/hero-satellite.jpg', heading: 'Global Geospatial for a Smarter World', subheading: 'Innovation • Cooperation • Shared Prosperity',
      primary_label: 'Explore Our Solutions', primary_href: 'solutions.html' }
  ];
  const ins = db.prepare(
    `INSERT INTO hero_slides (image, heading, subheading, primary_label, primary_href, secondary_label, secondary_href, published, display_order)
     VALUES (?,?,?,?,?,?,?,1,?)`
  );
  slides.forEach((s, i) => ins.run(s.image, s.heading, s.subheading, s.primary_label, s.primary_href, s.secondary_label, s.secondary_href, i + 1));
  console.log(`[migrate-full-content] hero slides imported=${slides.length}`);
  return slides.length;
}

function migrateFullContent(db) {
  db.exec("CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY, applied_at TEXT NOT NULL DEFAULT (datetime('now')))");
  const done = db.prepare('SELECT 1 FROM schema_migrations WHERE name = ?').get(NAME);
  if (done) {
    console.log('[migrate-full-content] already run, skipping');
    return;
  }

  console.log('[migrate-full-content] Starting full content import...');

  db.transaction(() => {
    importAssets(db);
    importSolutions(db);
    importCompanies(db);
    importInvestors(db);
    importEvents(db);
    importArticles(db);
    importCountries(db);
    importOpportunities(db);
    importPrograms(db);
    importUniversities(db);
    importVentures(db);
    importPartners(db);
    importGalleries(db);
    importHeroSlides(db);
  })();

  db.prepare('INSERT OR IGNORE INTO schema_migrations (name) VALUES (?)').run(NAME);
  console.log('[migrate-full-content] Content import complete!');
}

module.exports = migrateFullContent;
if (require.main === module) migrateFullContent(require('./index'));
