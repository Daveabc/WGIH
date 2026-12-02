'use strict';

/**
 * Phase 4 Migration — Seed all remaining hardcoded content from content.js into database
 * Runs once during initialization; checks for existing data to prevent duplicates
 * Uses synchronous better-sqlite3 API (not async/await)
 */

const fs = require('fs');
const path = require('path');

module.exports = function migrateRemainingContent(db) {
  console.log('[migrate] Phase 4: seeding remaining content types...');

  try {
    // Load content.js data
    const contentPath = path.join(__dirname, '../../content.js');
    if (!fs.existsSync(contentPath)) {
      console.warn('[migrate] content.js not found, skipping hardcoded migration');
      return;
    }

    // Load content data
    const contentModule = require(contentPath);
    const WGIH = contentModule.WGIH || global.WGIH || {};

    // 1. Migrate companies
    if (WGIH.companies && WGIH.companies.length) {
      migrateCompanies(db, WGIH.companies);
    }

    // 2. Migrate investors
    if (WGIH.investors && WGIH.investors.length) {
      migrateInvestors(db, WGIH.investors);
    }

    // 3. Migrate opportunities
    if (WGIH.opportunities && WGIH.opportunities.length) {
      migrateOpportunities(db, WGIH.opportunities);
    }

    // 4. Migrate sample events (if any)
    if (WGIH.events && WGIH.events.length) {
      migrateEvents(db, WGIH.events);
    }

    // 5. Migrate sample articles/news
    if (WGIH.articles && WGIH.articles.length) {
      migrateArticles(db, WGIH.articles);
    }

    // 6. Migrate partners
    if (WGIH.partners && WGIH.partners.length) {
      migratePartners(db, WGIH.partners);
    }

    // 7. Create sample announcements
    createSampleAnnouncements(db);

    // 8. Create sample hero slides
    createSampleHeroSlides(db);

    console.log('[migrate] Phase 4 complete');
  } catch (err) {
    console.error('[migrate] Phase 4 error:', err.message);
    throw err;
  }
};

function migrateCompanies(db, companies) {
  try {
    const existing = db.prepare('SELECT COUNT(*) as cnt FROM companies').get();
    if (existing && existing.cnt > 0) {
      console.log(`[migrate] companies: ${existing.cnt} existing, skipping`);
      return;
    }
  } catch (e) {
    // table may not exist yet
    return;
  }

  const stmt = db.prepare(`
    INSERT OR IGNORE INTO companies (id, name, intro, country, country_id, image, published, approval_status, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, 1, 'approved', datetime('now'), datetime('now'))
  `);

  let count = 0;
  for (const c of companies) {
    try {
      stmt.run(
        c.id,
        c.name,
        c.intro || c.mainProducts?.join(', ') || c.capability || '',
        c.country || '',
        null,
        c.image || ''
      );
      count++;
    } catch (e) {
      // Skip duplicate
    }
  }
  if (count > 0) console.log(`[migrate] companies: seeded ${count} records`);
}

function migrateInvestors(db, investors) {
  try {
    const existing = db.prepare('SELECT COUNT(*) as cnt FROM investors').get();
    if (existing && existing.cnt > 0) {
      console.log(`[migrate] investors: ${existing.cnt} existing, skipping`);
      return;
    }
  } catch (e) {
    return;
  }

  const stmt = db.prepare(`
    INSERT OR IGNORE INTO investors (id, name, headline, country, photo, published, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, 1, datetime('now'), datetime('now'))
  `);

  let count = 0;
  for (const inv of investors) {
    try {
      stmt.run(
        inv.id,
        inv.name,
        inv.headline || inv.sectors?.join(', ') || inv.background || '',
        inv.country || '',
        inv.photo || ''
      );
      count++;
    } catch (e) {
      // Skip duplicate
    }
  }
  if (count > 0) console.log(`[migrate] investors: seeded ${count} records`);
}

function migrateOpportunities(db, opportunities) {
  try {
    const existing = db.prepare('SELECT COUNT(*) as cnt FROM opportunities').get();
    if (existing && existing.cnt > 0) {
      console.log(`[migrate] opportunities: ${existing.cnt} existing, skipping`);
      return;
    }
  } catch (e) {
    return;
  }

  const stmt = db.prepare(`
    INSERT OR IGNORE INTO opportunities (title, role, where_text, need, published, created_at, updated_at)
    VALUES (?, ?, ?, ?, 1, datetime('now'), datetime('now'))
  `);

  let count = 0;
  for (const opp of opportunities) {
    try {
      stmt.run(
        `${opp.role} — ${opp.where}`,
        opp.role,
        opp.where,
        opp.need || ''
      );
      count++;
    } catch (e) {
      // Skip duplicate
    }
  }
  if (count > 0) console.log(`[migrate] opportunities: seeded ${count} records`);
}

function migrateEvents(db, events) {
  try {
    const existing = db.prepare('SELECT COUNT(*) as cnt FROM events').get();
    if (existing && existing.cnt > 0) {
      console.log(`[migrate] events: ${existing.cnt} existing, skipping`);
      return;
    }
  } catch (e) {
    return;
  }

  const stmt = db.prepare(`
    INSERT OR IGNORE INTO events (id, title, date, where_text, summary, image, published, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, 1, datetime('now'), datetime('now'))
  `);

  let count = 0;
  for (const e of events) {
    try {
      stmt.run(
        e.id,
        e.title,
        e.date || '',
        e.where || 'TBD',
        e.description || e.intro || '',
        e.image || ''
      );
      count++;
    } catch (e) {
      // Skip duplicate
    }
  }
  if (count > 0) console.log(`[migrate] events: seeded ${count} records`);
}

function migrateArticles(db, articles) {
  try {
    const existing = db.prepare('SELECT COUNT(*) as cnt FROM articles').get();
    if (existing && existing.cnt > 0) {
      console.log(`[migrate] articles: ${existing.cnt} existing, skipping`);
      return;
    }
  } catch (e) {
    return;
  }

  const stmt = db.prepare(`
    INSERT OR IGNORE INTO articles (id, title, body, cat, image, published, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, 1, datetime('now'), datetime('now'))
  `);

  let count = 0;
  for (const a of articles) {
    try {
      stmt.run(
        a.id,
        a.title,
        a.body || a.content || a.description || '',
        a.category || a.cat || 'News',
        a.image || ''
      );
      count++;
    } catch (e) {
      // Skip duplicate
    }
  }
  if (count > 0) console.log(`[migrate] articles: seeded ${count} records`);
}

function migratePartners(db, partners) {
  try {
    const existing = db.prepare('SELECT COUNT(*) as cnt FROM partners').get();
    if (existing && existing.cnt > 0) {
      console.log(`[migrate] partners: ${existing.cnt} existing, skipping`);
      return;
    }
  } catch (e) {
    return;
  }

  const stmt = db.prepare(`
    INSERT OR IGNORE INTO partners (name, logo, url, category, published, created_at, updated_at)
    VALUES (?, ?, ?, ?, 1, datetime('now'), datetime('now'))
  `);

  let count = 0;
  for (const p of partners) {
    try {
      stmt.run(
        p.name,
        p.logo || p.image || '',
        p.website || p.url || '',
        p.category || ''
      );
      count++;
    } catch (e) {
      // Skip duplicate
    }
  }
  if (count > 0) console.log(`[migrate] partners: seeded ${count} records`);
}

function createSampleAnnouncements(db) {
  try {
    const existing = db.prepare('SELECT COUNT(*) as cnt FROM announcements').get();
    if (existing && existing.cnt > 0) {
      console.log('[migrate] announcements: existing, skipping');
      return;
    }
  } catch (e) {
    return;
  }

  const announcements = [
    {
      title: 'GiT4NHDM 2026 Conference',
      body: '10–11 December 2026 • Shaoxing, China • The 11th International Conference on Geoinformation Technologies for Natural Hazards & Disaster Management'
    },
    {
      title: 'New Training Programs Available',
      body: 'Explore our updated GIS and remote-sensing academy programs for professionals and students.'
    },
    {
      title: 'Global Geospatial Directory Launch',
      body: 'Find vetted manufacturers, training providers, and investment opportunities in our comprehensive marketplace.'
    }
  ];

  const stmt = db.prepare(`
    INSERT INTO announcements (title, body, published, created_at, updated_at)
    VALUES (?, ?, 1, datetime('now'), datetime('now'))
  `);

  for (const a of announcements) {
    stmt.run(a.title, a.body);
  }
  console.log(`[migrate] announcements: seeded ${announcements.length} sample records`);
}

function createSampleHeroSlides(db) {
  try {
    const existing = db.prepare('SELECT COUNT(*) as cnt FROM hero_slides').get();
    if (existing && existing.cnt > 0) {
      console.log('[migrate] hero_slides: existing, skipping');
      return;
    }
  } catch (e) {
    return;
  }

  const slides = [
    {
      image: '/images/hero-satellite.jpg',
      heading: 'Global Geospatial for a Smarter World',
      subheading: 'Innovation • Cooperation • Shared Prosperity',
      primary_label: 'Explore Our Solutions',
      primary_href: '/solutions.html'
    },
    {
      image: '/images/git4nhdm-2026-poster.jpg',
      heading: 'GiT4NHDM 2026',
      subheading: '10–11 December 2026 • Shaoxing, China • Hybrid Event',
      primary_label: 'Conference Details',
      primary_href: '/git4nhdm-2026.html'
    }
  ];

  const stmt = db.prepare(`
    INSERT INTO hero_slides (image, heading, subheading, primary_label, primary_href, published, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, 1, datetime('now'), datetime('now'))
  `);

  for (const s of slides) {
    stmt.run(s.image, s.heading, s.subheading, s.primary_label, s.primary_href);
  }
  console.log(`[migrate] hero_slides: seeded ${slides.length} sample records`);
}
