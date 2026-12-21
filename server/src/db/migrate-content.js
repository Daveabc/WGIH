/**
 * Migration: Extract all content from content.js and populate database tables.
 * This script runs after schema is initialized and populates:
 * - hero_slides (homepage carousel)
 * - solutions (space & geospatial solutions)
 * - companies (manufacturers & suppliers)
 * - investors (investment opportunities)
 * - programs (training & academy)
 * - universities (education institutions)
 * - events (calendar events)
 * - articles (news & announcements)
 * - countries (country offices)
 * - opportunities (dealer/distributor roles)
 * - ventures (joint ventures & projects)
 * - partners (organization partners)
 *
 * Run from: npm run migrate-content (or node server/src/db/migrate-content.js)
 */

const Database = require('better-sqlite3');
const path = require('path');

// Every table this script wipes before re-inserting.
const SEEDED_TABLES = ['hero_slides', 'solutions', 'companies', 'investors', 'events', 'articles', 'countries',
  'opportunities', 'programs', 'universities', 'ventures', 'partners'];
const FORCE_TOKEN = 'I_UNDERSTAND_THIS_DELETES_CONTENT';

function migrateContent(db) {
  // If db not provided, create a new connection (for standalone runs)
  const inStandalone = !db;
  if (inStandalone) {
    const dbPath = process.env.DB_PATH || path.join(__dirname, '../../data/wgih.db');
    db = new Database(dbPath);
    db.pragma('foreign_keys = ON');
  }

  console.log('🚀 Starting content migration...');

  try {
  // SAFETY: this script starts with DELETE FROM on ~12 content tables. It may only run
  // against a database that has NO content at all (fresh install). A single empty table
  // (e.g. an admin deleted every hero slide) must never trigger a wipe.
  const populated = SEEDED_TABLES.filter((t) => {
    try { return db.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get().n > 0; } catch (_) { return false; }
  });
  if (populated.length) {
    if (process.env.WGIH_FORCE_CONTENT_RESEED !== FORCE_TOKEN) {
      console.log(`[migrate-content] database already has content (${populated.join(', ')}); NOT reseeding.`);
      return;
    }
    console.warn('[migrate-content] FORCED RESEED — deleting existing content tables as requested.');
  }

  // ============================================================================
  // HERO SLIDES (Homepage carousel)
  // ============================================================================
  console.log('\n📸 Migrating hero slides...');

  // Clear existing slides
  db.prepare('DELETE FROM hero_slides').run();

  const heroSlides = [
    {
      image: 'images/git4nhdm-2026-poster.jpg',
      heading: 'GiT4NHDM 2026',
      subheading: '10–11 December 2026 • Shaoxing, China • Hybrid Event',
      primary_label: 'Conference Details',
      primary_href: 'git4nhdm-2026.html',
      secondary_label: 'Program',
      secondary_href: 'images/documents/Program-Final.pdf',
      display_order: 1
    },
    {
      image: 'images/hero-satellite.jpg',
      heading: 'Global Geospatial for a Smarter World',
      subheading: 'Innovation • Cooperation • Shared Prosperity',
      primary_label: 'Explore Our Solutions',
      primary_href: 'solutions.html',
      secondary_label: null,
      secondary_href: null,
      display_order: 2
    }
  ];

  const insertHeroSlide = db.prepare(`
    INSERT INTO hero_slides (image, heading, subheading, primary_label, primary_href, secondary_label, secondary_href, display_order, published)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)
  `);

  heroSlides.forEach(slide => {
    insertHeroSlide.run(slide.image, slide.heading, slide.subheading, slide.primary_label, slide.primary_href, slide.secondary_label, slide.secondary_href, slide.display_order);
  });
  console.log(`✅ ${heroSlides.length} hero slides migrated`);

  // ============================================================================
  // SOLUTIONS (Space & Geospatial Solutions)
  // ============================================================================
  console.log('\n🛰️  Migrating solutions...');

  db.prepare('DELETE FROM solutions').run();

  const solutions = [
    {
      id: 'satellite',
      title: 'Satellite & Remote Sensing',
      group_key: 'service',
      sector: 'Earth observation',
      image: 'images/hero-satellite.jpg',
      icon: 'fa-satellite',
      tagline: 'See the world from space.',
      problem: 'Space imagery shows change that is hard to see on the ground.',
      workflow: JSON.stringify(['Choose the satellite or flight plan.', 'Download or order imagery.', 'Analyze change over time.', 'Apply the picture to decisions.']),
      data: JSON.stringify(['Optical imagery', 'Radar', 'Thermal', 'Elevation']),
      software: JSON.stringify(['Image processing', 'Change detection', 'Fusion']),
      hardware: JSON.stringify(['Processing workstations', 'Archive storage']),
      outputs: JSON.stringify(['Change maps', 'Hotspot briefs', 'Trend charts']),
      benefits: JSON.stringify(['Repeatable observation', 'Wide area cover', 'Historical record']),
      implementation: 'Start with one priority area and one satellite.',
      display_order: 1
    },
    {
      id: 'surveying',
      title: 'GIS & Mapping Services',
      group_key: 'service',
      sector: 'Surveying & Mapping',
      image: 'https://images.unsplash.com/photo-1524661135-423995f22d0b?auto=format&fit=crop&w=700&q=80',
      icon: 'fa-map',
      tagline: 'Build the base map.',
      problem: 'Without a trusted base map, every project starts from scratch.',
      workflow: JSON.stringify(['Plan the survey scope.', 'Collect field data.', 'Process into a spatial database.', 'Publish web and offline views.']),
      data: JSON.stringify(['Field observations', 'Control points', 'Imagery', 'Boundaries']),
      software: JSON.stringify(['GIS software', 'Web mapping', 'Field apps']),
      hardware: JSON.stringify(['Survey GNSS', 'Total stations', 'Field tablets']),
      outputs: JSON.stringify(['Vector base map', 'Raster background', 'Web tile service']),
      benefits: JSON.stringify(['Shared reference', 'Faster projects', 'Better decisions']),
      implementation: 'Fits roads, plants, housing and other civil works.',
      display_order: 2
    },
    {
      id: 'disaster',
      title: 'Disaster Monitoring',
      group_key: 'solution',
      sector: 'Disaster Management',
      image: 'images/gallery-1.jpg',
      icon: 'fa-triangle-exclamation',
      tagline: 'Watch hazards. Warn early. Prepare fast.',
      problem: 'Floods, landslides and earthquakes are hard to predict and even harder to respond to without real-time geographic data.',
      workflow: JSON.stringify(['Establish hazard baselines.', 'Set up monitoring.', 'Alert on anomalies.', 'Support evacuation and recovery.']),
      data: JSON.stringify(['Rainfall and river data', 'Satellite change', 'Terrain models', 'Community locations']),
      software: JSON.stringify(['Hazard modelling', 'Dashboard alerts', 'Mobile alerts']),
      hardware: JSON.stringify(['Weather stations', 'River gauges', 'Satellite ground station', 'Communication network']),
      outputs: JSON.stringify(['Risk maps', 'Early warnings', 'Evacuation routes', 'Recovery briefs']),
      benefits: JSON.stringify(['Time to prepare', 'Targeted response', 'Faster recovery', 'Lives saved']),
      implementation: 'A basin or coastal zone is a natural pilot.',
      display_order: 3
    },
    {
      id: 'agriculture',
      title: 'Smart Agriculture',
      group_key: 'solution',
      sector: 'Agriculture & Food Security',
      image: 'https://images.unsplash.com/photo-1625246333195-78d9c38ad449?auto=format&fit=crop&w=700&q=80',
      icon: 'fa-wheat',
      tagline: 'Grow better harvests on less land.',
      problem: 'Without a field-scale picture, farmers apply uniform treatments to fields that vary, wasting inputs and harming the environment.',
      workflow: JSON.stringify(['Map the field context.', 'Collect seasonal observations.', 'Advise on zone-by-zone treatment.', 'Track outcomes.']),
      data: JSON.stringify(['Field imagery', 'Soil maps', 'Weather', 'Crop calendar']),
      software: JSON.stringify(['Prescription mapping', 'Mobile advice', 'Yield prediction']),
      hardware: JSON.stringify(['Drones', 'Field sensors', 'Application equipment']),
      outputs: JSON.stringify(['Treatment maps', 'SMS advice', 'Yield forecasts']),
      benefits: JSON.stringify(['Higher yields', 'Lower costs', 'Better environment']),
      implementation: 'Start with one cooperative or smallholder group.',
      display_order: 4
    },
    {
      id: 'mining',
      title: 'Mining & Resources',
      group_key: 'solution',
      sector: 'Natural Resources',
      image: 'https://images.unsplash.com/photo-1578662996442-48f60103fc96?auto=format&fit=crop&w=700&q=80',
      icon: 'fa-mountain',
      tagline: 'Explore smarter. Mine safer. Restore right.',
      problem: 'Mining operations lack shared maps of geology, infrastructure, communities and environmental baselines.',
      workflow: JSON.stringify(['Map the landscape context.', 'Show heritage and community.', 'Monitor pit and waste.', 'Plan restoration.']),
      data: JSON.stringify(['Geological surveys', 'Satellite time series', 'Community data', 'Topographic models']),
      software: JSON.stringify(['Mineral exploration GIS', 'Change detection', 'Restoration design']),
      hardware: JSON.stringify(['Survey equipment', 'Drones', 'Lab analysis']),
      outputs: JSON.stringify(['Geological maps', 'Conflict briefs', 'Restoration plans']),
      benefits: JSON.stringify(['Faster permitting', 'Lower conflict', 'Planned restoration']),
      implementation: 'Works with exploration or production phase.',
      display_order: 5
    }
  ];

  const insertSolution = db.prepare(`
    INSERT INTO solutions (id, title, group_key, sector, image, icon, tagline, problem, workflow, data, software, hardware, outputs, benefits, implementation, display_order, published, approval_status)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 'approved')
  `);

  solutions.forEach(sol => {
    insertSolution.run(sol.id, sol.title, sol.group_key, sol.sector, sol.image, sol.icon, sol.tagline, sol.problem, sol.workflow, sol.data, sol.software, sol.hardware, sol.outputs, sol.benefits, sol.implementation, sol.display_order);
  });
  console.log(`✅ ${solutions.length} solutions migrated`);

  // ============================================================================
  // COMPANIES (Manufacturers & Suppliers)
  // ============================================================================
  console.log('\n🏭 Migrating companies...');

  db.prepare('DELETE FROM companies').run();

  const companies = [
    {
      id: 'byd',
      name: 'BYD',
      line: 'EV Cars & Batteries',
      category: 'Electric Vehicles',
      category_id: 'ev',
      country: 'China',
      iso: 'cn',
      flag: '🇨🇳',
      image: 'images/car.jpg',
      intro: 'Sample manufacturer profile used to show a direct-from-factory layout. This is not a confirmed WGIH listing and no verification is claimed.',
      capacity: 'Illustrative figures for the prototype: passenger EVs, commercial vehicles and battery packs, with export-oriented production lines.',
      contact_person: 'Sample export desk',
      contact_phone: '+86 755 0000 1100',
      contact_email: 'export.sample@example.com',
      contact_wechat: 'byd-sample',
      contact_address: 'Sample industrial park, Shenzhen',
      price: '¥199',
      display_order: 1
    },
    {
      id: 'sany',
      name: 'SANY',
      line: 'Construction Machinery',
      category: 'Construction Machinery',
      category_id: 'construction',
      country: 'China',
      iso: 'cn',
      flag: '🇨🇳',
      image: 'images/machine.jpg',
      intro: 'Sample heavy-equipment profile for the marketplace design. Not a confirmed WGIH supplier and not marked as verified.',
      capacity: 'Illustrative range: excavators, cranes, concrete machinery and road equipment.',
      contact_person: 'Sample channel manager',
      contact_phone: '+86 731 0000 2200',
      contact_email: 'channel.sample@example.com',
      contact_wechat: 'sany-sample',
      contact_address: 'Sample plant, Changsha',
      price: '¥199',
      display_order: 2
    },
    {
      id: 'huawei-sample',
      name: 'HUAWEI',
      line: 'ICT & Smart Devices',
      category: 'Telecommunications',
      category_id: 'telecom',
      country: 'China',
      iso: 'cn',
      flag: '🇨🇳',
      image: 'images/tower.jpg',
      intro: 'Sample ICT profile matching the business-page card. It is a design example, not a statement that Huawei is a WGIH partner or a verified listing.',
      capacity: 'Illustrative scope: network equipment, enterprise connectivity and device ecosystems.',
      contact_person: 'Sample cooperation desk',
      contact_phone: '+86 755 0000 3300',
      contact_email: 'ict.sample@example.com',
      contact_wechat: 'ict-sample',
      contact_address: 'Sample campus, Shenzhen',
      price: '¥299',
      display_order: 3
    }
  ];

  const insertCompany = db.prepare(`
    INSERT INTO companies (id, name, line, category, category_id, country, iso, flag, image, intro, capacity, contact_person, contact_phone, contact_email, contact_wechat, contact_address, price, display_order, published, approval_status)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 'approved')
  `);

  companies.forEach(comp => {
    insertCompany.run(comp.id, comp.name, comp.line, comp.category, comp.category_id, comp.country, comp.iso, comp.flag, comp.image, comp.intro, comp.capacity, comp.contact_person, comp.contact_phone, comp.contact_email, comp.contact_wechat, comp.contact_address, comp.price, comp.display_order);
  });
  console.log(`✅ ${companies.length} companies migrated`);

  // ============================================================================
  // INVESTORS (Investment Opportunities)
  // ============================================================================
  console.log('\n💰 Migrating investors...');

  db.prepare('DELETE FROM investors').run();

  const investors = [
    {
      id: 'invest-renewables',
      name: 'Sample Investor — China Renewable Energy Group',
      headline: 'Chinese capital seeking solar & battery-storage assembly partners in Africa',
      country: 'China',
      photo: 'https://images.unsplash.com/photo-1560250097-0b93528c311a?auto=format&fit=crop&w=500&q=80',
      background: 'Sample Chinese private energy-investment group exploring a manufacturing footprint in Africa. This is a design placeholder, not a confirmed investor.',
      budget_range: 'US$5M – 20M (illustrative range)',
      display_order: 1
    },
    {
      id: 'invest-agritech',
      name: 'Sample Investor — China AgriTech Partners',
      headline: 'Chinese fund looking for agri-machinery joint ventures in Africa & Asia',
      country: 'China',
      photo: 'https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?auto=format&fit=crop&w=500&q=80',
      background: 'Sample Chinese agritech fund with export-manufacturing experience, shown here as a layout example only.',
      budget_range: 'US$2M – 8M (illustrative range)',
      display_order: 2
    }
  ];

  const insertInvestor = db.prepare(`
    INSERT INTO investors (id, name, headline, country, photo, background, budget_range, display_order, published)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)
  `);

  investors.forEach(inv => {
    insertInvestor.run(inv.id, inv.name, inv.headline, inv.country, inv.photo, inv.background, inv.budget_range, inv.display_order);
  });
  console.log(`✅ ${investors.length} investors migrated`);

  // ============================================================================
  // EVENTS (Calendar Events)
  // ============================================================================
  console.log('\n📅 Migrating events...');

  db.prepare('DELETE FROM events').run();

  const events = [
    {
      id: 'summit-2026',
      title: 'Global Space & Geospatial Summit',
      date: 'Dec 15–18, 2025',
      where_text: 'Beijing, China',
      status: 'Upcoming',
      image: 'images/event-1.jpg',
      summary: 'Sample flagship gathering for space applications, geospatial practice and cooperation.',
      display_order: 1
    },
    {
      id: 'forum-singapore',
      title: 'Regional Geospatial Forum',
      date: 'Jan 15–17, 2026',
      where_text: 'Singapore',
      status: 'Upcoming',
      image: 'images/event-2.jpg',
      summary: 'Sample regional forum on cities, ports and shared data.',
      display_order: 2
    },
    {
      id: 'dubai-tech',
      title: 'Tech Innovation Conference',
      date: 'Feb 10–12, 2026',
      where_text: 'Dubai, UAE',
      status: 'Upcoming',
      image: 'images/event-3.jpg',
      summary: 'Sample industry conference linking energy, construction and geospatial tools.',
      display_order: 3
    }
  ];

  const insertEvent = db.prepare(`
    INSERT INTO events (id, title, date, where_text, status, image, summary, display_order, published)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)
  `);

  events.forEach(evt => {
    insertEvent.run(evt.id, evt.title, evt.date, evt.where_text, evt.status, evt.image, evt.summary, evt.display_order);
  });
  console.log(`✅ ${events.length} events migrated`);

  // ============================================================================
  // ARTICLES (News & Announcements)
  // ============================================================================
  console.log('\n📰 Migrating articles...');

  db.prepare('DELETE FROM articles').run();

  const articles = [
    {
      id: 'beijing-conference',
      title: 'International Geospatial Conference Opens in Beijing',
      cat: 'International Cooperation',
      date: 'Nov 12, 2025',
      image: 'images/news-1.jpg',
      body: JSON.stringify(['This sample story marks the opening of an international geospatial gathering in Beijing.', 'Delegates in the illustration compare earth-observation uses in agriculture, cities and disaster response.', 'Replace this text with the confirmed communiqué when the newsroom is live.']),
      display_order: 1
    },
    {
      id: 'ground-station',
      title: 'New Satellite Ground Station Commissioned',
      cat: 'Space and Satellite News',
      date: 'Nov 10, 2025',
      image: 'images/news-2.jpg',
      body: JSON.stringify(['A sample report on a ground station used to receive earth-observation data.', 'The prototype does not claim a specific new station has been commissioned by WGIH.', 'The layout is ready for a confirmed technical brief, photos and quotes.']),
      display_order: 2
    },
    {
      id: 'addis-demo',
      title: 'ETRSS-1 Ground Station Test in Addis Ababa',
      cat: 'Country Office Activities',
      date: 'Nov 08, 2025',
      image: 'images/news-3.jpg',
      body: JSON.stringify(['Sample country-office note about a ground-station demonstration in Addis Ababa.', 'Figures, partners and results should be added only when officially confirmed.', 'The Ethiopia office page links here as a local update.']),
      display_order: 3
    }
  ];

  const insertArticle = db.prepare(`
    INSERT INTO articles (id, title, cat, date, image, body, display_order, published)
    VALUES (?, ?, ?, ?, ?, ?, ?, 1)
  `);

  articles.forEach(art => {
    insertArticle.run(art.id, art.title, art.cat, art.date, art.image, art.body, art.display_order);
  });
  console.log(`✅ ${articles.length} articles migrated`);

  // ============================================================================
  // COUNTRIES (Country Offices)
  // ============================================================================
  console.log('\n🌍 Migrating countries...');

  db.prepare('DELETE FROM countries').run();

  const countries = [
    {
      id: 'ethiopia',
      name: 'Ethiopia',
      iso: 'et',
      flag: '🇪🇹',
      city: 'Addis Ababa',
      hero: 'images/city.jpg',
      intro: 'Sample country gateway showing how a WGIH office connects local institutions with the wider network.',
      blurb: 'Connecting Ethiopia to the Global Geospatial Community.',
      phone: '+251 11 123 4567',
      email: 'ethiopia@wgih.org',
      display_order: 1
    },
    {
      id: 'ghana',
      name: 'Ghana',
      iso: 'gh',
      flag: '🇬🇭',
      city: 'Accra',
      hero: 'images/port.jpg',
      intro: 'Sample West Africa gateway connecting Ghanaian institutions, businesses and professionals with the wider WGIH network.',
      blurb: 'Connecting Ghana to the Global Geospatial Community.',
      phone: '+233 30 000 0000',
      email: 'ghana@wgih.org',
      display_order: 2
    },
    {
      id: 'kenya',
      name: 'Kenya',
      iso: 'ke',
      flag: '🇰🇪',
      city: 'Nairobi',
      hero: 'images/city.jpg',
      intro: 'Sample East Africa office focused on cities, energy and regional training.',
      blurb: 'A sample hub for regional programs and business talks.',
      phone: '+254 20 000 0000',
      email: 'kenya@wgih.org',
      display_order: 3
    },
    {
      id: 'nigeria',
      name: 'Nigeria',
      iso: 'ng',
      flag: '🇳🇬',
      city: 'Abuja',
      hero: 'images/port.jpg',
      intro: 'Sample West Africa gateway for infrastructure, mapping and trade.',
      blurb: 'Connecting Nigerian institutions to sample WGIH services.',
      phone: '+234 9 000 0000',
      email: 'nigeria@wgih.org',
      display_order: 4
    },
    {
      id: 'south-africa',
      name: 'South Africa',
      iso: 'za',
      flag: '🇿🇦',
      city: 'Pretoria',
      hero: 'images/mine.jpg',
      intro: 'Sample southern office for industry, energy storage and research links.',
      blurb: 'A sample gateway for manufacturing partnerships.',
      phone: '+27 12 000 0000',
      email: 'southafrica@wgih.org',
      display_order: 5
    }
  ];

  const insertCountry = db.prepare(`
    INSERT INTO countries (id, name, iso, flag, city, hero, intro, blurb, phone, email, display_order, published, status)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 'active')
  `);

  countries.forEach(ctry => {
    insertCountry.run(ctry.id, ctry.name, ctry.iso, ctry.flag, ctry.city, ctry.hero, ctry.intro, ctry.blurb, ctry.phone, ctry.email, ctry.display_order);
  });
  console.log(`✅ ${countries.length} countries migrated`);

  // ============================================================================
  // OPPORTUNITIES (Dealer/Distributor Roles)
  // ============================================================================
  console.log('\n🤝 Migrating opportunities...');

  db.prepare('DELETE FROM opportunities').run();

  const opportunities = [
    {
      title: 'BYD - Country Distributor',
      role: 'Country distributor',
      where_text: 'Ethiopia, Kenya, Nigeria',
      need: 'Import, service workshops and parts',
      display_order: 1
    },
    {
      title: 'SANY - Authorized Dealer',
      role: 'Authorized dealer',
      where_text: 'East and West Africa',
      need: 'Workshop, technicians and stock',
      display_order: 2
    }
  ];

  const insertOpp = db.prepare(`
    INSERT INTO opportunities (title, role, where_text, need, display_order, published)
    VALUES (?, ?, ?, ?, ?, 1)
  `);

  opportunities.forEach(opp => {
    insertOpp.run(opp.title, opp.role, opp.where_text, opp.need, opp.display_order);
  });
  console.log(`✅ ${opportunities.length} opportunities migrated`);

  // ============================================================================
  // PROGRAMS (Training & Academy)
  // ============================================================================
  console.log('\n🎓 Migrating programs...');

  db.prepare('DELETE FROM programs').run();

  const programs = [
    {
      id: 'masters-geospatial',
      title: 'International Master\'s Program in Geospatial Science',
      summary: 'Sample degree pathway covering GIS, remote sensing and applications at a university genuinely recognised for geospatial research. Not a confirmed admission offer.',
      organizer: 'Wuhan University (School of Geodesy and Geomatics) with WGIH coordination',
      dates: 'Sep 2026 – Aug 2027',
      country: 'China',
      mode: 'On campus',
      funding: 'Fully Funded',
      image: 'images/campus.jpg',
      display_order: 1
    },
    {
      id: 'bsc-engineering',
      title: 'Bachelor\'s Pathway in Geomatics Engineering',
      summary: 'Illustrative undergraduate route into surveying and geomatics at a university with a genuine surveying and geo-informatics faculty.',
      organizer: 'Tongji University (College of Surveying and Geo-Informatics)',
      dates: 'Sep 2026 – Jul 2030',
      country: 'China',
      mode: 'On campus',
      funding: 'Partially Funded',
      image: 'images/grads.jpg',
      display_order: 2
    },
    {
      id: 'phd-remote',
      title: 'PhD Research in Remote Sensing',
      summary: 'Sample doctoral seat for applicants who already hold a master\'s degree, hosted at a genuine national remote-sensing research institute.',
      organizer: 'Aerospace Information Research Institute, Chinese Academy of Sciences',
      dates: '2026 intake',
      country: 'China',
      mode: 'On campus',
      funding: 'Fully Funded',
      image: 'images/satellite.jpg',
      display_order: 3
    }
  ];

  const insertProgram = db.prepare(`
    INSERT INTO programs (id, title, summary, organizer, dates, country, mode, funding, image, display_order, published)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
  `);

  programs.forEach(prog => {
    insertProgram.run(prog.id, prog.title, prog.summary, prog.organizer, prog.dates, prog.country, prog.mode, prog.funding, prog.image, prog.display_order);
  });
  console.log(`✅ ${programs.length} programs migrated`);

  // ============================================================================
  // UNIVERSITIES
  // ============================================================================
  console.log('\n🏛️  Migrating universities...');

  db.prepare('DELETE FROM universities').run();

  const universities = [
    {
      id: 'wuhan',
      name: 'Wuhan University',
      country: 'China',
      level: 'Master\'s and PhD',
      image: 'images/univ-wuhan.png',
      intro: 'Home to a leading national laboratory for surveying, mapping and remote sensing.',
      display_order: 1
    },
    {
      id: 'tongji',
      name: 'Tongji University',
      country: 'China',
      level: 'Bachelor\'s and Master\'s',
      image: 'images/univ-tongji.png',
      intro: 'Established surveying and geo-informatics faculty within a major research university.',
      display_order: 2
    },
    {
      id: 'beihang',
      name: 'Beihang University (BUAA)',
      country: 'China',
      level: 'Master\'s and PhD',
      image: 'images/univ-beihang.png',
      intro: 'A genuine centre for aerospace engineering and satellite-navigation research in China.',
      display_order: 3
    }
  ];

  const insertUni = db.prepare(`
    INSERT INTO universities (id, name, country, level, image, intro, display_order, published)
    VALUES (?, ?, ?, ?, ?, ?, ?, 1)
  `);

  universities.forEach(uni => {
    insertUni.run(uni.id, uni.name, uni.country, uni.level, uni.image, uni.intro, uni.display_order);
  });
  console.log(`✅ ${universities.length} universities migrated`);

  // ============================================================================
  // VENTURES (Joint Ventures & Projects)
  // ============================================================================
  console.log('\n🚀 Migrating ventures...');

  db.prepare('DELETE FROM ventures').run();

  const ventures = [
    {
      id: 'solar-jv',
      title: 'Regional solar assembly',
      description: 'Sample joint venture for renewable energy assembly in East Africa.',
      category: 'Renewable energy',
      status: 'Concept — sample',
      image: 'images/solar.jpg',
      display_order: 1
    },
    {
      id: 'gis-lab',
      title: 'National geospatial lab',
      description: 'Sample technology partnership for geospatial services.',
      category: 'Geospatial services',
      status: 'Early discussion — sample',
      image: 'images/gisScreen.jpg',
      display_order: 2
    },
    {
      id: 'battery',
      title: 'Battery storage assembly',
      description: 'Sample manufacturing partnership for energy storage.',
      category: 'Energy storage',
      status: 'Illustrative',
      image: 'images/evline.jpg',
      display_order: 3
    }
  ];

  const insertVenture = db.prepare(`
    INSERT INTO ventures (id, title, description, category, status, image, display_order, published, approval_status)
    VALUES (?, ?, ?, ?, ?, ?, ?, 1, 'approved')
  `);

  ventures.forEach(vent => {
    insertVenture.run(vent.id, vent.title, vent.description, vent.category, vent.status, vent.image, vent.display_order);
  });
  console.log(`✅ ${ventures.length} ventures migrated`);

  // ============================================================================
  // PARTNERS (Organization Partners)
  // ============================================================================
  console.log('\n👥 Migrating partners...');

  db.prepare('DELETE FROM partners').run();

  const partners = [
    {
      name: 'ESA',
      logo: 'images/partner-esa.svg',
      category: 'Space Agency',
      display_order: 1
    },
    {
      name: 'Airbus',
      logo: 'images/partner-airbus.svg',
      category: 'Technology',
      display_order: 2
    },
    {
      name: 'Alibaba',
      logo: 'images/partner-alibaba.svg',
      category: 'Technology',
      display_order: 3
    },
    {
      name: 'Google',
      logo: 'images/partner-google.svg',
      category: 'Technology',
      display_order: 4
    }
  ];

  const insertPartner = db.prepare(`
    INSERT INTO partners (name, logo, category, display_order, published)
    VALUES (?, ?, ?, ?, 1)
  `);

  partners.forEach(par => {
    insertPartner.run(par.name, par.logo, par.category, par.display_order);
  });
  console.log(`✅ ${partners.length} partners migrated`);

  console.log('\n✨ Content migration complete!');
  console.log('All content tables populated from content.js');

  } catch (err) {
    console.error('❌ Migration error:', err);
    if (inStandalone) process.exit(1);
    throw err;
  } finally {
    if (inStandalone) db.close();
  }
}

// Export for use in migrate.js or run standalone
module.exports = migrateContent;
module.exports.SEEDED_TABLES = SEEDED_TABLES;

// If run directly, execute migration
if (require.main === module) {
  migrateContent();
}
