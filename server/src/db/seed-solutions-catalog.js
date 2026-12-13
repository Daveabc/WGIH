'use strict';

// Idempotent starter catalogue import. Existing solution records are never overwritten.
const fs = require('fs');
const path = require('path');
if (!process.env.DB_PATH) throw new Error('DB_PATH is required. Refusing to seed a default database.');
if (!fs.existsSync(process.env.DB_PATH)) throw new Error('Database file not found: ' + process.env.DB_PATH);
const db = require('./index');
const source = path.resolve(__dirname, '../../../data/solutions-catalog.json');
const catalog = JSON.parse(fs.readFileSync(source, 'utf8'));
const columns = new Set(db.prepare('PRAGMA table_info(solutions)').all().map((c) => c.name));
if (!columns.size) throw new Error('solutions table is missing. Apply the reviewed schema-only migration first.');
const allowed = ['id','title','group_key','sector','icon','tagline','problem','workflow','data','software','hardware','outputs','benefits','implementation'];
const insert = db.prepare(`INSERT INTO solutions (${allowed.filter((c) => columns.has(c)).join(',')}) VALUES (${allowed.filter((c) => columns.has(c)).map((c) => '@'+c).join(',')})`);
const exists = db.prepare('SELECT 1 FROM solutions WHERE id = ?');
let added = 0, skipped = 0;
const run = db.transaction(() => { for (const item of catalog.solutions) { if (exists.get(item.id)) { skipped++; continue; } const row = {}; for (const key of allowed) if (columns.has(key)) row[key] = item[key] ?? null; insert.run(row); added++; } });
run();
console.log(JSON.stringify({ total: catalog.solutions.length, added, skipped, categories: catalog.categories.length }, null, 2));
