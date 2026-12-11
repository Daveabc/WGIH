'use strict';

const assert = require('node:assert/strict');
const app = require('../src/app');
const db = require('../src/db');

const endpoints = [
  'homepage',
  'countries',
  'hero_slides',
  'articles',
  'events',
  'companies',
  'programs',
  'universities',
  'solutions',
  'ventures',
  'partners',
  'investors',
  'opportunities',
  'announcements',
  'galleries'
];

(async () => {
  let server;

  try {
    server = app.listen(0, '127.0.0.1');
    await new Promise(resolve => server.once('listening', resolve));

    const base = `http://127.0.0.1:${server.address().port}`;

    for (const endpoint of endpoints) {
      const response = await fetch(`${base}/api/public/${endpoint}`);
      const body = await response.text();

      assert.equal(
        response.status,
        200,
        `${endpoint}: HTTP ${response.status}: ${body.slice(0, 500)}`
      );

      let json;
      try {
        json = JSON.parse(body);
      } catch {
        throw new Error(`${endpoint}: response was not valid JSON`);
      }

      assert.ok(
        json && typeof json === 'object',
        `${endpoint}: unexpected response format`
      );

      console.log(`PASS ${endpoint}: HTTP 200`);
    }

    console.log('\nALL PUBLIC CMS API CHECKS PASSED');
  } finally {
    if (server) {
      await new Promise(resolve => server.close(resolve));
    }
    if (db.open) db.close();
  }
})().catch(error => {
  console.error('\nCMS API TEST FAILED:', error.message);
  process.exitCode = 1;
});
