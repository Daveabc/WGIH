'use strict';

/**
 * Media Library core: storage location, upload validation (extension + magic
 * bytes + size), reference scanning and URL rewriting.
 *
 * Uploaded bytes live in MEDIA_DIR (default: <dir of DB_PATH>/media), which is
 * outside the static web root and outside SQLite. Imported legacy assets stay
 * where they are (storage='static') and are never moved, renamed or deleted.
 */

const fs = require('fs');
const path = require('path');
const db = require('../db');

const MEDIA_DIR = process.env.MEDIA_DIR || path.join(path.dirname(db.DB_PATH), 'media');
const TMP_DIR = path.join(MEDIA_DIR, '_tmp');
for (const d of [MEDIA_DIR, TMP_DIR]) fs.mkdirSync(d, { recursive: true, mode: 0o750 });

const MB = 1024 * 1024;
const CATEGORIES = ['representatives', 'news', 'events', 'programs', 'training', 'companies',
  'partners', 'gallery', 'banners', 'documents', 'general'];

// ext -> { mime, kind, max, sig(buf) }
const zip = (b) => b.length > 3 && b[0] === 0x50 && b[1] === 0x4b && b[2] === 0x03 && b[3] === 0x04;
const ole = (b) => b.length > 7 && b.readUInt32BE(0) === 0xd0cf11e0 && b.readUInt32BE(4) === 0xa1b11ae1;
const TYPES = {
  jpg: { mime: 'image/jpeg', kind: 'image', max: 10 * MB, sig: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  jpeg: { mime: 'image/jpeg', kind: 'image', max: 10 * MB, sig: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  png: { mime: 'image/png', kind: 'image', max: 10 * MB, sig: (b) => b.readUInt32BE(0) === 0x89504e47 },
  gif: { mime: 'image/gif', kind: 'image', max: 10 * MB, sig: (b) => b.toString('latin1', 0, 4) === 'GIF8' },
  webp: { mime: 'image/webp', kind: 'image', max: 10 * MB, sig: (b) => b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP' },
  svg: { mime: 'image/svg+xml', kind: 'image', max: 2 * MB, sig: (b) => svgSafe(b) },
  mp4: { mime: 'video/mp4', kind: 'video', max: 150 * MB, sig: (b) => b.toString('latin1', 4, 8) === 'ftyp' },
  webm: { mime: 'video/webm', kind: 'video', max: 150 * MB, sig: (b) => b.readUInt32BE(0) === 0x1a45dfa3 },
  pdf: { mime: 'application/pdf', kind: 'document', max: 30 * MB, sig: (b) => b.toString('latin1', 0, 5) === '%PDF-' },
  docx: { mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', kind: 'document', max: 30 * MB, sig: zip },
  xlsx: { mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', kind: 'document', max: 30 * MB, sig: zip },
  pptx: { mime: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', kind: 'document', max: 30 * MB, sig: zip },
  doc: { mime: 'application/msword', kind: 'document', max: 30 * MB, sig: ole },
  xls: { mime: 'application/vnd.ms-excel', kind: 'document', max: 30 * MB, sig: ole },
  ppt: { mime: 'application/vnd.ms-powerpoint', kind: 'document', max: 30 * MB, sig: ole },
};
const ABS_MAX = 150 * MB;

/** SVG is XML that browsers can execute; reject anything scriptable. */
function svgSafe(buf) {
  const t = buf.toString('utf8').slice(0, 2 * MB).toLowerCase();
  if (!t.includes('<svg')) return false;
  return !/<script|<foreignobject|<iframe|<embed|<object|\son[a-z]+\s*=|javascript:|data:text\/html|<!entity/.test(t);
}

function extOf(name) { return path.extname(String(name || '')).slice(1).toLowerCase(); }

/** Validate a file already on disk. Returns { ok, ext, mime, kind, error }. */
function validateFile(filePath, originalName, size) {
  const ext = extOf(originalName);
  const t = TYPES[ext];
  if (!t) return { ok: false, error: `File type ".${ext || '?'}" is not allowed. Allowed: ${Object.keys(TYPES).join(', ')}.` };
  if (size > t.max) return { ok: false, error: `File is too large (${(size / MB).toFixed(1)} MB). Limit for .${ext} is ${t.max / MB} MB.` };
  if (size === 0) return { ok: false, error: 'File is empty.' };
  const fd = fs.openSync(filePath, 'r');
  try {
    const head = Buffer.alloc(Math.min(size, ext === 'svg' ? 2 * MB : 16));
    fs.readSync(fd, head, 0, head.length, 0);
    if (head.length < 12 && ext !== 'svg') return { ok: false, error: 'File is corrupt or too small.' };
    if (!t.sig(head)) return { ok: false, error: `File content does not match its ".${ext}" extension (or contains unsafe content).` };
  } finally { fs.closeSync(fd); }
  return { ok: true, ext, mime: t.mime, kind: t.kind };
}

function safeName(name) {
  const base = path.basename(String(name || 'file')).replace(/[^\w.\- ()]+/g, '_').slice(0, 120);
  return base || 'file';
}

/** Directory holding the public static site (where legacy assets live). */
function staticRoot() {
  const cands = [process.env.STATIC_ROOT, '/var/www/wgih', '/var/www/wgih-staging', path.resolve(__dirname, '..', '..', '..')].filter(Boolean);
  return cands.find((c) => fs.existsSync(path.join(c, 'images'))) || cands[cands.length - 1];
}

/** Absolute disk path for a media row, or null if not locatable. */
function diskPath(row) {
  if (row.storage === 'upload') return path.join(MEDIA_DIR, row.stored_name);
  const root = staticRoot();
  const p = path.resolve(root, row.source_path || '');
  return p.startsWith(path.resolve(root)) ? p : null;
}

// --- Reference scanning ---------------------------------------------------
const SCAN_TABLES = ['countries', 'companies', 'investors', 'programs', 'events', 'articles', 'announcements',
  'galleries', 'partners', 'hero_slides', 'solutions', 'universities', 'ventures'];
const SKIP_COLS = new Set(['id', 'created_at', 'updated_at']);

function textColumns(table) {
  return db.prepare(`PRAGMA table_info(${table})`).all()
    .filter((c) => /TEXT|CHAR|^$/i.test(c.type || '') && !SKIP_COLS.has(c.name)).map((c) => c.name);
}

/** All URL spellings under which a media row can be referenced. */
function urlVariants(row) {
  const v = new Set([row.public_url]);
  if (row.source_path) { v.add(row.source_path); v.add('/' + row.source_path.replace(/^\/+/, '')); }
  // Longest first so "/images/a.jpg" is rewritten before its "images/a.jpg" substring.
  return [...v].filter(Boolean).sort((a, b) => b.length - a.length);
}

function findReferences(row) {
  const refs = [];
  const variants = urlVariants(row);
  for (const t of SCAN_TABLES) {
    const pk = db.prepare(`PRAGMA table_info(${t})`).all().find((c) => c.pk) ? 'rowid' : 'rowid';
    for (const col of textColumns(t)) {
      for (const u of variants) {
        const hits = db.prepare(`SELECT ${pk} AS rid, id FROM ${t} WHERE instr(${col}, ?) > 0 LIMIT 20`).all(u);
        for (const h of hits) refs.push({ table: t, id: h.id ?? h.rid, column: col });
      }
    }
  }
  const att = db.prepare('SELECT id, content_type, content_id FROM content_attachments WHERE media_id = ?').all(row.id);
  for (const a of att) refs.push({ table: 'content_attachments', id: a.id, column: `${a.content_type}:${a.content_id}` });
  const seen = new Set();
  return refs.filter((r) => { const k = `${r.table}|${r.id}|${r.column}`; if (seen.has(k)) return false; seen.add(k); return true; });
}

/** Point every reference to oldUrl(s) at newUrl (used when replacing an asset). */
function rewriteReferences(row, newUrl) {
  let n = 0;
  const tx = db.transaction(() => {
    for (const t of SCAN_TABLES) {
      for (const col of textColumns(t)) {
        for (const u of urlVariants(row)) {
          if (u === newUrl) continue;
          n += db.prepare(`UPDATE ${t} SET ${col} = replace(${col}, ?, ?) WHERE instr(${col}, ?) > 0`).run(u, newUrl, u).changes;
        }
      }
    }
  });
  tx();
  return n;
}

function categoryFor(relPath) {
  const p = relPath.toLowerCase();
  if (p.includes('/reps/') || p.includes('/leaders/')) return 'representatives';
  if (p.includes('/documents/')) return 'documents';
  if (/(^|\/)news-/.test(p)) return 'news';
  if (/(^|\/)event-|poster/.test(p)) return 'events';
  if (/gallery-/.test(p)) return 'gallery';
  if (/training/.test(p)) return 'training';
  if (/(^|\/)partner-|univ-/.test(p)) return 'partners';
  if (/-logo|logo/.test(p)) return /wgih/.test(p) ? 'general' : 'companies';
  if (/hero-|world-map/.test(p)) return 'banners';
  return 'general';
}

module.exports = { staticRoot, MEDIA_DIR, TMP_DIR, TYPES, CATEGORIES, ABS_MAX, validateFile, safeName, extOf, diskPath,
  findReferences, rewriteReferences, categoryFor };
