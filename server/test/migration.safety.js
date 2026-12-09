'use strict';
/* Migration safety tests — run on TEMP databases only. `npm run test:migrations` */
const fs = require('fs'); const os = require('os'); const path = require('path'); const assert = require('assert'); const { execFileSync } = require('child_process');
const SERVER = path.join(__dirname, '..');
const run = (dbPath, script, env = {}) => execFileSync(process.execPath, [path.join(SERVER, script)], { env: { ...process.env, DB_PATH: dbPath, MEDIA_DIR: path.join(path.dirname(dbPath), 'media'), SKIP_BACKUP: '1', ...env }, encoding: 'utf8' });
const open = (p) => new (require('better-sqlite3'))(p);
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'wgih-mig-'));

// 1. Fresh install: legacy content seeds once, then never again.
let d = tmp(); let db = path.join(d, 'a.db');
run(db, 'src/db/migrate.js'); let c = open(db);
assert.ok(c.prepare('SELECT COUNT(*) n FROM hero_slides').get().n > 0 && c.prepare('SELECT COUNT(*) n FROM articles').get().n > 0, 'fresh install seeded');
console.log('ok  fresh install seeds content once');

// 2. Admin deletes ALL slides + partners, adds own news, then a deploy runs the migration again: nothing is re-seeded or wiped.
c.prepare('DELETE FROM hero_slides').run(); c.prepare('DELETE FROM partners').run(); c.prepare("DELETE FROM schema_migrations WHERE name='legacy-content-seed-v1'").run(); // even if the marker were lost
c.prepare("INSERT INTO articles (id,title,approval_status,published) VALUES ('mine','My own news','approved',1)").run(); const before = c.prepare('SELECT COUNT(*) n FROM articles').get().n; c.close();
const out = run(db, 'src/db/migrate.js'); c = open(db);
assert.strictEqual(c.prepare('SELECT COUNT(*) n FROM hero_slides').get().n, 0, 'deleted slides must not come back'); assert.strictEqual(c.prepare('SELECT COUNT(*) n FROM partners').get().n, 0);
assert.strictEqual(c.prepare('SELECT COUNT(*) n FROM articles').get().n, before); assert.ok(c.prepare("SELECT 1 FROM articles WHERE id='mine'").get()); assert.ok(/skipped permanently/.test(out), out);
console.log('ok  re-running migrate never re-seeds or wipes admin-managed content');

// 3. Calling the legacy script directly on a populated DB (the old wipe path) is a no-op without the force token.
const direct = run(db, 'src/db/migrate-content.js'); c.close(); c = open(db);
assert.ok(/NOT reseeding/.test(direct), direct); assert.ok(c.prepare("SELECT 1 FROM articles WHERE id='mine'").get()); assert.strictEqual(c.prepare('SELECT COUNT(*) n FROM hero_slides').get().n, 0);
run(db, 'src/db/migrate-content.js', { WGIH_FORCE_CONTENT_RESEED: '1' }); c.close(); c = open(db); assert.ok(c.prepare("SELECT 1 FROM articles WHERE id='mine'").get(), 'old "=1" flag no longer forces a wipe');
console.log('ok  legacy script refuses to wipe populated DB (old WGIH_FORCE_CONTENT_RESEED=1 no longer works)');

// 4. Existing production-like DB (content + users, no markers): CMS migration backs up first, keeps every row and user.
d = tmp(); db = path.join(d, 'p.db'); run(db, 'src/db/migrate.js'); c = open(db);
c.prepare("INSERT INTO users (username,email,password_hash,role_id) VALUES ('prod','p@x.t','HASH',(SELECT id FROM roles WHERE name='member'))").run();
c.prepare('DELETE FROM schema_migrations').run(); c.prepare('DELETE FROM media').run(); const art = c.prepare('SELECT COUNT(*) n FROM articles').get().n; c.close();
const o4 = run(db, 'src/db/migrate.js', { SKIP_BACKUP: '' }); c = open(db);
assert.ok(/verified backup/.test(o4), 'backup made'); const bk = fs.readdirSync(path.join(d, 'backups')); assert.strictEqual(bk.length, 1); const b = open(path.join(d, 'backups', bk[0]));
assert.strictEqual(b.prepare('SELECT password_hash h FROM users WHERE username=?').get('prod').h, 'HASH'); assert.strictEqual(b.pragma('integrity_check', { simple: true }), 'ok'); b.close();
assert.strictEqual(c.prepare('SELECT COUNT(*) n FROM articles').get().n, art); assert.strictEqual(c.prepare("SELECT password_hash h FROM users WHERE username='prod'").get().h, 'HASH');
const again = run(db, 'src/db/migrate.js', { SKIP_BACKUP: '' }); assert.ok(!/verified backup/.test(again), 'no second backup'); assert.strictEqual(open(db).prepare('SELECT COUNT(*) n FROM media').get().n, c.prepare('SELECT COUNT(*) n FROM media').get().n);
console.log('ok  production-style DB: verified backup first, users/passwords/content intact, rerun is a no-op');
console.log('\nMIGRATION SAFETY TESTS PASSED');
