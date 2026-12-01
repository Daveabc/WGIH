# WGIH API (backend)

Node.js + Express + SQLite backend for WGIH — authentication, roles, and (in later
phases) content administration. The public website stays static HTML/CSS/JS; this
service runs separately and is reached at `/api/*` through Nginx.

> **Not deployed as static files.** This `server/` folder is excluded from the
> website rsync in `.github/workflows/deploy.yml`. It is installed to
> `/opt/wgih-api` on the server and run under systemd. The SQLite database lives
> **outside** the web root and is never downloadable.

## Stack

- Express 4, `better-sqlite3`, `express-session` + `better-sqlite3-session-store`
- `bcryptjs` (password hashing), `helmet`, `express-rate-limit`, `csrf-csrf` (double-submit CSRF)
- `nodemailer` for email (OPTIONAL — disabled until SMTP is configured)

## Roles

`super_admin` · `admin` · `country_rep` · `member`. Authorization is enforced
server-side in `src/middleware/auth.mw.js` and the route handlers — never by the
frontend alone. The Super Admin is a private control account: it never appears in
`/api/users` listings and cannot be modified/demoted by an Admin.

## Local development

```bash
cd server
npm install
# minimal local env (http, no SMTP):
DB_PATH=./data/dev.db SESSION_SECRET=dev CSRF_SECRET=dev COOKIE_SECURE=false \
  node src/db/migrate.js
DB_PATH=./data/dev.db SUPERADMIN_USERNAME=root SUPERADMIN_EMAIL=you@example.com \
  SUPERADMIN_PASSWORD=ChangeThis123 node src/db/seed-superadmin.js
DB_PATH=./data/dev.db SESSION_SECRET=dev CSRF_SECRET=dev COOKIE_SECURE=false \
  PORT=3001 node src/app.js
```

Then: `GET /api/health`, `GET /api/csrf-token`, `POST /api/auth/register|login`, etc.
All state-changing requests need the `x-csrf-token` header (value from
`/api/csrf-token`) and must send cookies (`credentials: include`).

## Environment

See `.env.example` for every variable. Key ones:

| Var | Purpose |
|-----|---------|
| `DB_PATH` | Absolute path to the SQLite file (outside web root), e.g. `/opt/wgih-api/data/wgih.db` |
| `SESSION_SECRET`, `CSRF_SECRET` | Long random strings |
| `COOKIE_SECURE` | `true` in production (HTTPS) |
| `SMTP_*` | Leave `SMTP_HOST` empty to keep email disabled; codes are logged instead |
| `REQUIRE_EMAIL_VERIFICATION`, `REQUIRE_ADMIN_OTP` | Security toggles |

## Email / OTP status

Email verification, login OTP, and password reset are **implemented but inert**
until real SMTP credentials are supplied. With no SMTP configured, codes are
written to the server log (never silently "sent"). To enable: fill `SMTP_*` in
`.env` and restart the service.

## Production layout

```
/opt/wgih-api/            # this folder, rsynced here (not under /var/www)
  src/ ...
  data/wgih.db            # SQLite, chmod 600, NOT web-reachable
  .env                    # secrets (not in git)
systemd: wgih-api.service # runs `node src/app.js` on 127.0.0.1:3001, restarts on boot
nginx: location /api/ { proxy_pass http://127.0.0.1:3001; }
```

## Database export / restore

SQLite is a single file. To take a **consistent** snapshot while the service runs,
use the backup API (safe with WAL) rather than copying the file directly:

```bash
# Export (consistent copy):
sqlite3 /opt/wgih-api/data/wgih.db ".backup '/home/admin/backups/wgih-db-$(date +%F).db'"

# Restore (stop service first to avoid writers):
sudo systemctl stop wgih-api
cp /home/admin/backups/wgih-db-YYYY-MM-DD.db /opt/wgih-api/data/wgih.db
chown wgih-ci:wgih-ci /opt/wgih-api/data/wgih.db && chmod 600 /opt/wgih-api/data/wgih.db
sudo systemctl start wgih-api
```

The daily `backup.sh` cron also archives the DB (via `.backup`) and uploaded media
alongside the existing web-root/nginx/SSL backups.

## Migrating to PostgreSQL later

The schema (`src/db/schema.sql`) uses plain types and explicit foreign keys, and
all data access goes through `src/repositories/*` with parameterized statements.
To move to Postgres: port `schema.sql` types (TEXT→TEXT/VARCHAR, INTEGER PK
AUTOINCREMENT→SERIAL/IDENTITY, `datetime('now')`→`now()`), swap the driver in
`src/db/index.js`, and adjust the session store. No business logic changes.
