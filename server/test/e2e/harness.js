'use strict';
/* E2E harness: temp copy of the dev DB + the real Express app + a static server for the site that proxies /api. */
const fs = require('fs'); const os = require('os'); const path = require('path'); const http = require('http');
const SITE = require('path').resolve(__dirname, '..', '..', '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'wgih-e2e-'));
fs.copyFileSync(path.join(SITE, 'server/data/wgih.db'), path.join(tmp, 'wgih.db'));
Object.assign(process.env, { DB_PATH: path.join(tmp, 'wgih.db'), MEDIA_DIR: path.join(tmp, 'media'), STATIC_ROOT: SITE, COOKIE_SECURE: 'false',
  SESSION_SECRET: 'e2e-session-secret-e2e-session-secret', CSRF_SECRET: 'e2e-csrf-secret-e2e-csrf-secret', PORT: '0', SKIP_BACKUP: '1' });
const req = (p) => require(path.join(SITE, 'server', p));
req('src/db/migrate.js');
const db = req('src/db'); const bcrypt = req('node_modules/bcryptjs');
const mk = (u, role, country) => Number(db.prepare(`INSERT INTO users (username,email,password_hash,role_id,country_id,status,email_verified,must_change_password)
  VALUES (?,?,?,(SELECT id FROM roles WHERE name=?),?, 'active',1,0)`).run(u, u + '@t.test', bcrypt.hashSync('Passw0rd!x', 4), role, country || null).lastInsertRowid);
const ids = { admin: mk('e_admin', 'super_admin'), rep: mk('e_rep', 'country_rep'), rep2: mk('e_rep2', 'country_rep') };
req('src/repositories/countries.repo.js').assignRep('ghana', ids.rep);
const app = req('src/app.js');
const MIME = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.svg': 'image/svg+xml', '.pdf': 'application/pdf', '.webp': 'image/webp' };
let apiUp = true;
exports.setApiUp = (v) => { apiUp = v; };
exports.start = () => new Promise((resolve) => {
  const api = app.listen(0, '127.0.0.1', () => {
    const apiPort = api.address().port;
    const web = http.createServer((rq, rs) => {
      const url = decodeURIComponent(rq.url.split('?')[0]);
      if (url.startsWith('/api/')) {
        if (!apiUp) { rs.writeHead(503); return rs.end('down'); }
        const p = http.request({ host: '127.0.0.1', port: apiPort, path: rq.url, method: rq.method, headers: { ...rq.headers, host: 'localhost' } }, (r) => { rs.writeHead(r.statusCode, r.headers); r.pipe(rs); });
        p.on('error', () => { rs.writeHead(502); rs.end(); }); return rq.pipe(p);
      }
      const ROOT = path.resolve(SITE); const f = path.join(ROOT, url === '/' ? 'index.html' : url);
      if (!f.startsWith(ROOT) || /[\\/]server[\\/]/.test(f) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { rs.writeHead(404); return rs.end('nf'); }
      rs.writeHead(200, { 'content-type': MIME[path.extname(f).toLowerCase()] || 'application/octet-stream' }); fs.createReadStream(f).pipe(rs);
    }).listen(0, '127.0.0.1', () => resolve({ base: `http://127.0.0.1:${web.address().port}`, db, ids, tmp, close: () => { web.close(); api.close(); } }));
  });
});
