'use strict';

const db = require('../db');

const FIELDS = ['name', 'iso', 'flag', 'city', 'intro', 'blurb', 'phone', 'email', 'hero', 'rep_user_id', 'display_order', 'published', 'status',
  'rep_name', 'rep_title', 'rep_bio', 'rep_photo', 'rep_email', 'rep_phone', 'public_contact', 'details', 'map_x', 'map_y'];
const REP_EDITABLE = ['city', 'intro', 'blurb', 'phone', 'email', 'hero', 'rep_name', 'rep_title', 'rep_bio', 'rep_photo', 'rep_email', 'rep_phone', 'public_contact', 'details'];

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

/** Assign (or clear, userId=null) the representative of a country, keeping
 *  users.country_id and countries.rep_user_id in agreement. Returns {ok,error}. */
function assignRep(countryId, userId) {
  const tx = db.transaction(() => {
    if (!byId.get(countryId)) return { ok: false, error: 'Country not found.' };
    if (userId) {
      const u = db.prepare('SELECT u.id, r.name AS role FROM users u JOIN roles r ON r.id = u.role_id WHERE u.id = ?').get(userId);
      if (!u) return { ok: false, error: 'User not found.' };
      if (u.role !== 'country_rep') return { ok: false, error: 'Only users with the Country Representative role can be assigned.' };
      // a user represents one country: release their previous country
      db.prepare('UPDATE countries SET rep_user_id = NULL WHERE rep_user_id = ? AND id != ?').run(userId, countryId);
    }
    // release the previous holder of this country
    db.prepare('UPDATE users SET country_id = NULL WHERE country_id = ? AND (? IS NULL OR id != ?)').run(countryId, userId, userId);
    db.prepare("UPDATE countries SET rep_user_id = ?, updated_at = datetime('now') WHERE id = ?").run(userId || null, countryId);
    if (userId) db.prepare("UPDATE users SET country_id = ?, updated_at = datetime('now') WHERE id = ?").run(countryId, userId);
    return { ok: true };
  });
  return tx();
}

function remove(id) {
  return db.transaction(() => {
    db.prepare('UPDATE users SET country_id = NULL WHERE country_id = ?').run(id);
    return db.prepare('DELETE FROM countries WHERE id = ?').run(id).changes;
  })();
}

module.exports = {
  REP_EDITABLE, assignRep, remove,
  list: () => all.all(),
  getById: (id) => byId.get(id),
  create,
  update,
};
