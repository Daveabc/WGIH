'use strict';

const db = require('../db');

const FIELDS = ['name', 'iso', 'flag', 'city', 'intro', 'blurb', 'phone', 'email', 'hero', 'rep_user_id', 'display_order', 'published', 'status'];

const all = db.prepare('SELECT * FROM countries ORDER BY display_order ASC, name ASC');
const byId = db.prepare('SELECT * FROM countries WHERE id = ?');

function pick(input) {
  const out = {};
  for (const f of FIELDS) if (input[f] !== undefined) out[f] = input[f];
  return out;
}

function slug(base) {
  return String(base || 'country').toLowerCase().trim()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48) || 'country';
}

function create(input) {
  const data = pick(input);
  data.id = input.id || slug(input.name);
  const cols = Object.keys(data);
  db.prepare(`INSERT INTO countries (${cols.join(', ')}) VALUES (${cols.map((c) => '@' + c).join(', ')})`).run(data);
  return byId.get(data.id);
}

function update(id, input) {
  const data = pick(input);
  const cols = Object.keys(data);
  if (!cols.length) return byId.get(id);
  data.__id = id;
  db.prepare(`UPDATE countries SET ${cols.map((c) => c + ' = @' + c).join(', ')}, updated_at = datetime('now') WHERE id = @__id`).run(data);
  return byId.get(id);
}

module.exports = {
  list: () => all.all(),
  getById: (id) => byId.get(id),
  create,
  update,
};
