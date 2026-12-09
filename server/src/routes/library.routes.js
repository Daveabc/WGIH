'use strict';

/**
 * Media Library + content attachments + controlled file serving.
 *   /api/media            list/upload/edit/replace/delete (admin; reps may upload & list)
 *   /api/attachments      per-content document attachments
 *   /api/files/:id/:name  controlled delivery of uploaded files (public vs private)
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const express = require('express');
const multer = require('multer');
const db = require('../db');
const svc = require('../services/media.service');
const contentTypes = require('../content/contentTypes');
const repo = require('../repositories/content.repo');
const audit = require('../repositories/audit.repo');
const { requireAuth } = require('../middleware/auth.mw');

const isAdmin = (u) => u.role === 'admin' || u.role === 'super_admin';
const canUpload = (u) => isAdmin(u) || u.role === 'country_rep';
const ip = (req) => req.ip || null;

const upload = multer({
  dest: svc.TMP_DIR,
  limits: { fileSize: svc.ABS_MAX, files: 20 },
});

/** Move a validated temp upload into MEDIA_DIR and insert its media row. */
function storeUpload(file, user, { category, alt_text, visibility }) {
  const v = svc.validateFile(file.path, file.originalname, file.size);
  if (!v.ok) { fs.unlink(file.path, () => {}); return { ok: false, name: file.originalname, error: v.error }; }
  const stored = `${crypto.randomBytes(16).toString('hex')}.${v.ext}`;
  fs.renameSync(file.path, path.join(svc.MEDIA_DIR, stored));
  const cat = svc.CATEGORIES.includes(category) ? category : (v.kind === 'document' ? 'documents' : 'general');
  const info = db.prepare(`INSERT INTO media (original_name, stored_name, storage, mime, ext, size, category, alt_text, visibility, public_url, uploaded_by)
    VALUES (?, ?, 'upload', ?, ?, ?, ?, ?, ?, '', ?)`)
    .run(svc.safeName(file.originalname), stored, v.mime, v.ext, file.size, cat, alt_text || null,
      visibility === 'private' ? 'private' : 'public', user.id);
  const id = info.lastInsertRowid;
  const url = `/api/files/${id}/${encodeURIComponent(svc.safeName(file.originalname))}`;
  db.prepare('UPDATE media SET public_url = ? WHERE id = ?').run(url, id);
  return { ok: true, item: decorate(db.prepare('SELECT * FROM media WHERE id = ?').get(id)) };
}

function decorate(r) {
  if (!r) return r;
  return { ...r, kind: (svc.TYPES[r.ext] || {}).kind || 'other', url: r.public_url };
}

function multerErr(err, res) {
  const msg = err.code === 'LIMIT_FILE_SIZE' ? 'File exceeds the maximum upload size.' : (err.message || 'Upload failed.');
  return res.status(400).json({ error: 'upload_failed', message: msg });
}

/* ------------------------------------------------------------------ media */
const media = express.Router();

media.get('/', requireAuth, (req, res) => {
  const u = req.session.user;
  if (!isAdmin(u) && u.role !== 'country_rep') return res.status(403).json({ error: 'forbidden', message: 'Not permitted.' });
  const { q, category, kind } = req.query;
  const where = []; const p = {};
  if (q) { where.push('(original_name LIKE @q OR alt_text LIKE @q OR source_path LIKE @q)'); p.q = `%${q}%`; }
  if (category && category !== 'all') { where.push('category = @category'); p.category = category; }
  if (kind === 'image') where.push("mime LIKE 'image/%'");
  else if (kind === 'video') where.push("mime LIKE 'video/%'");
  else if (kind === 'document') where.push("mime NOT LIKE 'image/%' AND mime NOT LIKE 'video/%'");
  if (!isAdmin(u)) where.push("(visibility = 'public' OR uploaded_by = @uid)"), p.uid = u.id;
  const limit = Math.min(Number(req.query.limit) || 60, 200);
  const offset = Math.max(Number(req.query.offset) || 0, 0);
  const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const total = db.prepare(`SELECT COUNT(*) n FROM media ${w}`).get(p).n;
  const items = db.prepare(`SELECT * FROM media ${w} ORDER BY created_at DESC, id DESC LIMIT ${limit} OFFSET ${offset}`).all(p).map(decorate);
  res.json({ ok: true, total, items, categories: svc.CATEGORIES });
});

media.post('/', requireAuth, (req, res) => {
  const u = req.session.user;
  if (!canUpload(u)) return res.status(403).json({ error: 'forbidden', message: 'Not permitted to upload.' });
  upload.array('files', 20)(req, res, (err) => {
    if (err) return multerErr(err, res);
    const files = req.files || [];
    if (!files.length) return res.status(400).json({ error: 'no_file', message: 'No file received.' });
    const opts = req.body || {};
    if (!isAdmin(u)) opts.visibility = 'public'; // reps cannot create private/system files
    const results = files.map((f) => storeUpload(f, u, opts));
    results.filter((r) => r.ok).forEach((r) => audit.log({ actorUserId: u.id, action: 'media.upload', targetType: 'media', targetId: r.item.id, ip: ip(req) }));
    const okItems = results.filter((r) => r.ok).map((r) => r.item);
    const errors = results.filter((r) => !r.ok).map((r) => ({ name: r.name, message: r.error }));
    res.status(okItems.length ? 201 : 400).json({ ok: okItems.length > 0, items: okItems, errors });
  });
});

media.patch('/:id', requireAuth, (req, res) => {
  const u = req.session.user;
  if (!isAdmin(u)) return res.status(403).json({ error: 'forbidden', message: 'Administrators only.' });
  const row = db.prepare('SELECT * FROM media WHERE id = ?').get(req.params.id);
  if (!row) return res.status(404).json({ error: 'not_found', message: 'Media not found.' });
  const b = req.body || {};
  const category = svc.CATEGORIES.includes(b.category) ? b.category : row.category;
  const visibility = ['public', 'private'].includes(b.visibility) ? b.visibility : row.visibility;
  db.prepare("UPDATE media SET category=?, visibility=?, alt_text=?, original_name=?, updated_at=datetime('now') WHERE id=?")
    .run(category, visibility, b.alt_text ?? row.alt_text, b.original_name ? svc.safeName(b.original_name) : row.original_name, row.id);
  res.json({ ok: true, item: decorate(db.prepare('SELECT * FROM media WHERE id = ?').get(row.id)) });
});

media.get('/:id/references', requireAuth, (req, res) => {
  if (!isAdmin(req.session.user)) return res.status(403).json({ error: 'forbidden', message: 'Administrators only.' });
  const row = db.prepare('SELECT * FROM media WHERE id = ?').get(req.params.id);
  if (!row) return res.status(404).json({ error: 'not_found', message: 'Media not found.' });
  res.json({ ok: true, references: svc.findReferences(row) });
});

// Replace the file behind a media item. Existing references are kept working:
// uploaded items keep their URL; imported static items are never overwritten —
// the new upload gets a new URL and every reference is rewritten to it.
media.post('/:id/replace', requireAuth, (req, res) => {
  const u = req.session.user;
  if (!isAdmin(u)) return res.status(403).json({ error: 'forbidden', message: 'Administrators only.' });
  const row = db.prepare('SELECT * FROM media WHERE id = ?').get(req.params.id);
  if (!row) return res.status(404).json({ error: 'not_found', message: 'Media not found.' });
  upload.single('file')(req, res, (err) => {
    if (err) return multerErr(err, res);
    if (!req.file) return res.status(400).json({ error: 'no_file', message: 'No file received.' });
    const v = svc.validateFile(req.file.path, req.file.originalname, req.file.size);
    if (!v.ok) { fs.unlink(req.file.path, () => {}); return res.status(400).json({ error: 'invalid_file', message: v.error }); }
    const stored = `${crypto.randomBytes(16).toString('hex')}.${v.ext}`;
    fs.renameSync(req.file.path, path.join(svc.MEDIA_DIR, stored));
    const newUrl = `/api/files/${row.id}/${encodeURIComponent(svc.safeName(req.file.originalname))}`;
    let rewritten = 0;
    db.transaction(() => {
      rewritten = svc.rewriteReferences(row, newUrl);
      db.prepare(`UPDATE media SET stored_name=?, storage='upload', mime=?, ext=?, size=?, original_name=?, public_url=?, updated_at=datetime('now') WHERE id=?`)
        .run(stored, v.mime, v.ext, req.file.size, svc.safeName(req.file.originalname), newUrl, row.id);
    })();
    if (row.storage === 'upload') fs.unlink(path.join(svc.MEDIA_DIR, row.stored_name), () => {});
    audit.log({ actorUserId: u.id, action: 'media.replace', targetType: 'media', targetId: row.id, detail: { rewritten }, ip: ip(req) });
    res.json({ ok: true, rewritten, item: decorate(db.prepare('SELECT * FROM media WHERE id = ?').get(row.id)) });
  });
});

media.delete('/:id', requireAuth, (req, res) => {
  const u = req.session.user;
  const row = db.prepare('SELECT * FROM media WHERE id = ?').get(req.params.id);
  if (!row) return res.status(404).json({ error: 'not_found', message: 'Media not found.' });
  const own = row.uploaded_by === u.id && u.role === 'country_rep';
  if (!isAdmin(u) && !own) return res.status(403).json({ error: 'forbidden', message: 'You cannot delete this file.' });
  const refs = svc.findReferences(row);
  if (refs.length && !(isAdmin(u) && req.query.force === '1')) {
    return res.status(409).json({ error: 'in_use', message: `This file is used in ${refs.length} place(s). Remove it there first, or confirm forced deletion.`, references: refs });
  }
  db.transaction(() => {
    db.prepare('DELETE FROM content_attachments WHERE media_id = ?').run(row.id);
    db.prepare('DELETE FROM media WHERE id = ?').run(row.id);
  })();
  // Only files WE stored are removed from disk; imported site assets are never deleted.
  if (row.storage === 'upload') fs.unlink(path.join(svc.MEDIA_DIR, row.stored_name), () => {});
  audit.log({ actorUserId: u.id, action: 'media.delete', targetType: 'media', targetId: row.id, detail: { forced: refs.length > 0, storage: row.storage }, ip: ip(req) });
  res.json({ ok: true });
});

/* ------------------------------------------------------------ attachments */
const attachments = express.Router();

function contentAccess(user, typeName, id) {
  const type = contentTypes.get(typeName);
  if (!type) return { status: 404, msg: 'Unknown content type.' };
  const row = repo.getById(type, id);
  if (!row) return { status: 404, msg: 'Record not found.' };
  if (isAdmin(user)) return { ok: true, type, row };
  if (user.role === 'country_rep' && type.countryScoped && !type.adminOnly && row.country_id === user.countryId) return { ok: true, type, row };
  if (user.role === 'member' && type.userOwned && row.submitted_by === user.id) return { ok: true, type, row };
  return { status: 403, msg: 'You cannot manage attachments on this record.' };
}

attachments.get('/:type/:id', requireAuth, (req, res) => {
  const a = contentAccess(req.session.user, req.params.type, req.params.id);
  if (!a.ok) return res.status(a.status).json({ error: 'forbidden', message: a.msg });
  const items = db.prepare(`SELECT a.*, m.original_name, m.ext, m.size, m.public_url, m.visibility FROM content_attachments a
    JOIN media m ON m.id = a.media_id WHERE a.content_type = ? AND a.content_id = ? ORDER BY a.display_order, a.id`)
    .all(req.params.type, String(req.params.id));
  res.json({ ok: true, items });
});

attachments.post('/:type/:id', requireAuth, (req, res) => {
  const a = contentAccess(req.session.user, req.params.type, req.params.id);
  if (!a.ok) return res.status(a.status).json({ error: 'forbidden', message: a.msg });
  const b = req.body || {};
  const m = db.prepare('SELECT * FROM media WHERE id = ?').get(b.media_id);
  if (!m) return res.status(400).json({ error: 'bad_media', message: 'Select a file from the Media Library.' });
  const next = db.prepare('SELECT COALESCE(MAX(display_order),0)+1 n FROM content_attachments WHERE content_type=? AND content_id=?').get(req.params.type, String(req.params.id)).n;
  // Non-admins may not publish a private file's download link.
  const downloadable = b.downloadable === 0 || b.downloadable === false ? 0 : (m.visibility === 'private' ? 0 : 1);
  const info = db.prepare('INSERT INTO content_attachments (content_type, content_id, media_id, title, description, downloadable, display_order) VALUES (?,?,?,?,?,?,?)')
    .run(req.params.type, String(req.params.id), m.id, b.title || m.original_name, b.description || null, downloadable, next);
  res.status(201).json({ ok: true, id: info.lastInsertRowid });
});

function attRow(req, res) {
  const att = db.prepare('SELECT * FROM content_attachments WHERE id = ?').get(req.params.attId);
  if (!att) { res.status(404).json({ error: 'not_found', message: 'Attachment not found.' }); return null; }
  const a = contentAccess(req.session.user, att.content_type, att.content_id);
  if (!a.ok) { res.status(a.status).json({ error: 'forbidden', message: a.msg }); return null; }
  return att;
}

attachments.patch('/item/:attId', requireAuth, (req, res) => {
  const att = attRow(req, res); if (!att) return;
  const b = req.body || {};
  const mediaId = b.media_id ? (db.prepare('SELECT id FROM media WHERE id = ?').get(b.media_id) || {}).id : att.media_id;
  db.prepare('UPDATE content_attachments SET title=?, description=?, downloadable=?, display_order=?, media_id=? WHERE id=?')
    .run(b.title ?? att.title, b.description ?? att.description, b.downloadable === undefined ? att.downloadable : (b.downloadable ? 1 : 0),
      b.display_order ?? att.display_order, mediaId || att.media_id, att.id);
  res.json({ ok: true });
});

attachments.delete('/item/:attId', requireAuth, (req, res) => {
  const att = attRow(req, res); if (!att) return;
  db.prepare('DELETE FROM content_attachments WHERE id = ?').run(att.id); // detaches only; the file stays in the library
  res.json({ ok: true });
});

/* ---------------------------------------------------------- file delivery */
const files = express.Router();

files.get('/:id/:name?', (req, res) => {
  const row = db.prepare("SELECT * FROM media WHERE id = ? AND storage = 'upload'").get(req.params.id);
  if (!row) return res.status(404).json({ error: 'not_found', message: 'File not found.' });
  if (row.visibility === 'private') {
    const u = req.session && req.session.user;
    if (!u) return res.status(401).json({ error: 'auth_required', message: 'Please log in.' });
    if (!isAdmin(u) && row.uploaded_by !== u.id) return res.status(403).json({ error: 'forbidden', message: 'You do not have access to this file.' });
    res.set('Cache-Control', 'private, no-store');
  } else {
    res.set('Cache-Control', 'public, max-age=3600');
  }
  const p = path.join(svc.MEDIA_DIR, row.stored_name);
  if (!fs.existsSync(p)) return res.status(404).json({ error: 'missing', message: 'File is missing from storage.' });
  const inline = row.mime.startsWith('image/') || row.mime.startsWith('video/') || row.mime === 'application/pdf';
  res.set({
    'Content-Type': row.mime,
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox",
    'Cross-Origin-Resource-Policy': 'cross-origin',
    'Content-Disposition': `${inline && req.query.download !== '1' ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(row.original_name)}`,
  });
  res.sendFile(p);
});

module.exports = { media, attachments, files };
