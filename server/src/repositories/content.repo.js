'use strict';

/**
 * Generic, config-driven data access for all content types. Column names come
 * only from the trusted contentTypes config (never from client input), so the
 * dynamically-built SQL is safe; all values are bound parameters.
 */

const db = require('../db');

/** Build a slug id from a name/title, de-duplicated against the table. */
function makeSlug(table, base) {
  const root = String(base || 'item')
    .toLowerCase().trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48) || 'item';
  let slug = root;
  let n = 1;
  const exists = db.prepare(`SELECT 1 FROM ${table} WHERE id = ?`);
  while (exists.get(slug)) slug = `${root}-${++n}`;
  return slug;
}

/** Keep only whitelisted, provided fields. */
function pick(type, input) {
  const out = {};
  for (const f of type.fields) {
    if (f === 'id') continue;
    if (input[f] !== undefined) out[f] = input[f];
  }
  return out;
}

function list(type, { where = {}, includeUnpublished = true, limit = 500, offset = 0 } = {}) {
  const clauses = [];
  const params = {};
  for (const [k, v] of Object.entries(where)) {
    clauses.push(`${k} = @${k}`);
    params[k] = v;
  }
  if (!includeUnpublished) {
    clauses.push('published = 1');
    // Only filter by approval_status if the column exists on this table.
    if (Object.prototype.hasOwnProperty.call(columnsOf(type), 'approval_status')) {
      clauses.push("approval_status = 'approved'");
    }
  }
  const whereSql = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
  params.limit = limit;
  params.offset = offset;
  return db.prepare(
    `SELECT * FROM ${type.table} ${whereSql} ORDER BY display_order ASC, rowid DESC LIMIT @limit OFFSET @offset`
  ).all(params);
}

function getById(type, id) {
  return db.prepare(`SELECT * FROM ${type.table} WHERE id = ?`).get(id);
}

function create(type, input, { submittedBy = null, approvalStatus = 'approved' } = {}) {
  const data = pick(type, input);
  if (type.idType === 'slug') {
    data.id = makeSlug(type.table, input.id || input.name || input.title);
  }
  if (type.userOwned) data.submitted_by = submittedBy;
  if (Object.prototype.hasOwnProperty.call(columnsOf(type), 'approval_status')) {
    data.approval_status = approvalStatus;
  }
  // Manually ordered lists (slides, partners, gallery) append to the end unless an order is given;
  // otherwise a new row (default 0) would jump ahead of everything the admin already arranged.
  if (type.appendOrder && input.display_order === undefined && Object.prototype.hasOwnProperty.call(columnsOf(type), 'display_order')) {
    data.display_order = db.prepare(`SELECT COALESCE(MAX(display_order), 0) + 1 AS n FROM ${type.table}`).get().n;
  }
  const cols = Object.keys(data);
  const placeholders = cols.map((c) => `@${c}`).join(', ');
  const info = db.prepare(
    `INSERT INTO ${type.table} (${cols.join(', ')}) VALUES (${placeholders})`
  ).run(data);
  const id = type.idType === 'slug' ? data.id : info.lastInsertRowid;
  return getById(type, id);
}

function update(type, id, input) {
  const data = pick(type, input);
  delete data.id;
  const cols = Object.keys(data);
  if (!cols.length) return getById(type, id);
  const setSql = cols.map((c) => `${c} = @${c}`).join(', ');
  data.__id = id;
  const hasUpdated = Object.prototype.hasOwnProperty.call(columnsOf(type), 'updated_at');
  const tail = hasUpdated ? ", updated_at = datetime('now')" : '';
  db.prepare(`UPDATE ${type.table} SET ${setSql}${tail} WHERE id = @__id`).run(data);
  return getById(type, id);
}

function setFlags(type, id, { published, approvalStatus, displayOrder } = {}) {
  const sets = [];
  const params = { id };
  if (published !== undefined) { sets.push('published = @published'); params.published = published ? 1 : 0; }
  if (approvalStatus !== undefined) { sets.push('approval_status = @approval_status'); params.approval_status = approvalStatus; }
  if (displayOrder !== undefined) { sets.push('display_order = @display_order'); params.display_order = displayOrder; }
  if (!sets.length) return getById(type, id);
  // updated_at only exists on most tables; guard it.
  const hasUpdated = Object.prototype.hasOwnProperty.call(columnsOf(type), 'updated_at');
  const tail = hasUpdated ? ", updated_at = datetime('now')" : '';
  db.prepare(`UPDATE ${type.table} SET ${sets.join(', ')}${tail} WHERE id = @id`).run(params);
  return getById(type, id);
}

function remove(type, id) {
  return db.prepare(`DELETE FROM ${type.table} WHERE id = ?`).run(id).changes;
}

// Cache of column sets per table.
const _colCache = {};
function columnsOf(type) {
  if (!_colCache[type.table]) {
    const cols = db.prepare(`PRAGMA table_info(${type.table})`).all();
    _colCache[type.table] = Object.fromEntries(cols.map((c) => [c.name, true]));
  }
  return _colCache[type.table];
}

module.exports = { list, getById, create, update, setFlags, remove, columnsOf, makeSlug };
