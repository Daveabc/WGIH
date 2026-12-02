'use strict';

/**
 * One-time content migration: load hardcoded content.js data into the database.
 * This script is meant to run once during deployment to transition from content.js
 * to database-driven content. It's safe to re-run (uses IF NOT EXISTS patterns).
 */

const db = require('./index');

// Helper: insert only if not exists (by id)
function insertIfNotExists(table, row) {
  const cols = Object.keys(row);
  const vals = cols.map((c) => row[c]);
  const placeholders = cols.map(() => '?').join(',');
  try {
    db.prepare(`INSERT INTO ${table} (${cols.join(',')}) VALUES (${placeholders})`).run(...vals);
    return true;
  } catch (e) {
    if (e.message.includes('UNIQUE')) return false;
    throw e;
  }
}

// SOLUTIONS: core offerings like satellite, surveying, disaster, etc.
function migrateSolutions() {
  const solutions = [
    {
      id: 'satellite',
      title: 'Satellite & Remote Sensing',
      group_key: 'service',
      sector: 'Earth observation',
      icon: 'fa-satellite',
      tagline: 'Turn raw orbital data into decisions people can act on.',
      image: 'images/hero-satellite.jpg',
      banner: 'https://images.unsplash.com/photo-1567604130959-7ea7ab2a7807?auto=format&fit=crop&w=1200&q=80',
      problem: 'Teams often receive satellite scenes too late, in the wrong format, or without a clear link to the decision they need to make.',
      workflow: JSON.stringify(['Define the question and the area of interest.', 'Select optical or radar scenes and the revisit needed.', 'Process, mosaic and classify the imagery.', 'Publish maps and alerts to the people who act on them.']),
      outputs: JSON.stringify(['Updated base maps', 'Change alerts', 'Image briefs for ministries and operators']),
      implementation: 'WGIH can coordinate data access, processing partners and training.',
      published: 1,
      display_order: 1
    },
    {
      id: 'surveying',
      title: 'Surveying and Mapping',
      group_key: 'solution',
      sector: 'Surveying and Mapping',
      icon: 'fa-ruler-combined',
      tagline: 'Plan roads, parcels and cities on a map that is actually current.',
      image: 'images/hero-satellite.jpg',
      banner: 'https://images.unsplash.com/photo-1581091226825-a6a2a5aee158?auto=format&fit=crop&w=1400&q=80',
      problem: 'National and project maps fall out of date, so roads, parcels and construction sites are planned on incomplete pictures.',
      workflow: JSON.stringify(['Plan the survey control.', 'Capture GNSS, drone or aerial data.', 'Adjust, compile and quality-check the map.', 'Deliver layers to land, engineering and city teams.']),
      outputs: JSON.stringify(['Orthophotos', 'Contours and 3D surfaces', 'Updated base-map layers']),
      implementation: 'Suitable for national mapping updates, corridor surveys and city base maps.',
      published: 1,
      display_order: 2
    },
    {
      id: 'disaster',
      title: 'Disaster Monitoring and Early Warning',
      group_key: 'solution',
      sector: 'Disaster Monitoring',
      icon: 'fa-house-flood-water',
      tagline: 'See the water before it reaches the village.',
      image: 'images/hero-satellite.jpg',
      banner: 'https://images.unsplash.com/photo-1547683905-f686c993aae5?auto=format&fit=crop&w=1200&q=80',
      problem: 'Floods, storms and landslides move faster than paper maps. Authorities need one picture of exposure, water and access.',
      workflow: JSON.stringify(['Map people, roads and critical buildings.', 'Bring in rainfall, river, terrain and satellite flood extent.', 'Model likely impact and watch live sensors.', 'Open a simple dashboard for warning and response.']),
      outputs: JSON.stringify(['Early-warning maps', 'Exposed-population figures', 'Response priorities and access routes']),
      implementation: 'WGIH partners choose systems, sensors and training per country.',
      published: 1,
      display_order: 3
    },
    {
      id: 'agriculture',
      title: 'Precision Agriculture',
      group_key: 'solution',
      sector: 'Agriculture & Environment',
      icon: 'fa-leaf',
      tagline: 'Know your land and your season before planting.',
      image: 'images/hero-satellite.jpg',
      banner: 'https://images.unsplash.com/photo-1500382017468-9049fed747ef?auto=format&fit=crop&w=1200&q=80',
      problem: 'Farmers and ministries lack timely data on soil, water, pest risk and yield potential.',
      workflow: JSON.stringify(['Map fields and soil.',
 'Monitor growth and stress during the season.', 'Compare harvest to prediction.', 'Adjust management next season.']),
      outputs: JSON.stringify(['Field-scale recommendations', 'Season-long monitoring maps', 'Yield-trend insights']),
      implementation: 'Combines satellite, drone and ground data with agronomic models.',
      published: 1,
      display_order: 4
    }
  ];
  let count = 0;
  for (const s of solutions) {
    if (insertIfNotExists('solutions', s)) count++;
  }
  console.log(`[migrate] +${count} solutions`);
}

// UNIVERSITIES: training programs
function migrateUniversities() {
  const unis = [
    {
      id: 'bootcamp-geo',
      name: 'GEOSPATIAL BOOTCAMP',
      level: 'postgraduate',
      mode: 'hybrid',
      duration: '12 weeks',
      image: 'images/training-image.jpg',
      intro: 'An intensive introduction to geospatial analysis, GIS, remote sensing and mapping for professionals.',
      published: 1,
      display_order: 1
    },
    {
      id: 'course-gis-intro',
      name: 'GIS Fundamentals',
      level: 'professional',
      mode: 'online',
      duration: '8 weeks',
      image: 'images/training-image.jpg',
      intro: 'An introduction to geographic information systems and spatial data handling.',
      published: 1,
      display_order: 2
    },
    {
      id: 'course-rs-basics',
      name: 'Remote Sensing Essentials',
      level: 'professional',
      mode: 'online',
      duration: '6 weeks',
      image: 'images/training-image.jpg',
      intro: 'Learn satellite image interpretation, processing and analysis.',
      published: 1,
      display_order: 3
    }
  ];
  let count = 0;
  for (const u of unis) {
    if (insertIfNotExists('universities', u)) count++;
  }
  console.log(`[migrate] +${count} universities`);
}

// VENTURES: projects and partnerships
function migrateVentures() {
  const ventures = [
    {
      id: 'venture-mapping-hub',
      title: 'Regional Geospatial Data Hub',
      description: 'A collaborative platform for sharing and accessing geospatial data across the region.',
      category: 'data',
      status: 'active',
      published: 1,
      display_order: 1
    },
    {
      id: 'venture-training-network',
      title: 'Pan-African Training Network',
      description: 'Coordinated training programs across multiple African countries.',
      category: 'capacity',
      status: 'active',
      published: 1,
      display_order: 2
    },
    {
      id: 'venture-disaster-response',
      title: 'Disaster Response Coordination',
      description: 'Real-time mapping and coordination for disaster response.',
      category: 'emergency',
      status: 'active',
      published: 1,
      display_order: 3
    }
  ];
  let count = 0;
  for (const v of ventures) {
    if (insertIfNotExists('ventures', v)) count++;
  }
  console.log(`[migrate] +${count} ventures`);
}

function migrateHomepageSections() {
  const sections = [
    { section_key: 'hero', title: 'Hero Banner', visible: 1, display_order: 0 },
    { section_key: 'news', title: 'News & Announcements', visible: 1, display_order: 1 },
    { section_key: 'announcements', title: 'Featured Announcements', visible: 1, display_order: 2 },
    { section_key: 'gallery', title: 'Photo Gallery', visible: 1, display_order: 3 },
    { section_key: 'companies', title: 'Featured Companies', visible: 1, display_order: 4 },
    { section_key: 'investors', title: 'Featured Investors', visible: 1, display_order: 5 },
    { section_key: 'programs', title: 'Programs', visible: 1, display_order: 6 },
    { section_key: 'events', title: 'Events', visible: 1, display_order: 7 },
    { section_key: 'opportunities', title: 'Opportunities', visible: 1, display_order: 8 }
  ];
  let count = 0;
  for (const s of sections) {
    if (insertIfNotExists('homepage_sections', s)) count++;
  }
  console.log(`[migrate] +${count} homepage_sections`);
}

function migrateHeroSlides() {
  const slides = [
    {
      image: 'images/git4nhdm-2026-poster.jpg',
      heading: 'GiT4NHDM 2026',
      subheading: '10–11 December 2026 • Shaoxing, China • Hybrid Event',
      primary_label: 'Conference Details',
      primary_href: 'git4nhdm-2026.html',
      published: 1,
      display_order: 0
    },
    {
      image: 'images/hero-satellite.jpg',
      heading: 'Global Geospatial for a Smarter World',
      subheading: 'Innovation • Cooperation • Shared Prosperity',
      primary_label: 'Explore Our Solutions',
      primary_href: 'solutions.html',
      published: 1,
      display_order: 1
    }
  ];
  let count = 0;
  for (const s of slides) {
    if (insertIfNotExists('hero_slides', s)) count++;
  }
  console.log(`[migrate] +${count} hero_slides`);
}

module.exports = function migrateContent() {
  console.log('[migrate-content] Starting hardcoded → database migration...');
  migrateSolutions();
  migrateUniversities();
  migrateVentures();
  migrateHomepageSections();
  migrateHeroSlides();
  console.log('[migrate-content] Done.');
};
