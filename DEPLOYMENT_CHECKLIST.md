# WGIH Phase 2–5 Deployment Checklist

**Status:** Code-complete. Ready for deployment and end-to-end testing.

**Last Updated:** 2026-12-14

---

## Pre-Deployment Verification

### Environment Setup
- [ ] `.env` file configured with:
  - `DATABASE_URL` pointing to `server/data/wgih.db`
  - `SESSION_SECRET` (strong random 32+ char string)
  - `CSRF_SECRET` (strong random 32+ char string)
  - `PORT` (default 3001)
  - `HOST` (default 127.0.0.1 for dev, actual host for prod)
  - `COOKIE_SECURE=true` (production)
  - `SMTP_HOST`, `SMTP_PORT` for email (or omit to log codes to console)

### Dependencies
- [ ] `npm install` runs without errors
- [ ] `server/package.json` has all required packages:
  - better-sqlite3, express, helmet, bcryptjs, multer, csrf-csrf, etc.

### Database Initialization
```bash
cd server
npm run migrate
```
- [ ] Runs without errors
- [ ] Creates `data/wgih.db` with 14 content tables
- [ ] Seeds 4 roles (super_admin, admin, country_rep, member)
- [ ] Seeds 10 homepage sections
- [ ] Optionally migrates hardcoded content from `content.js` into database

---

## Deployment Steps

### 1. Backend Startup
```bash
cd server
npm start
```
- [ ] Server listens on http://HOST:PORT
- [ ] Console logs: `[wgih-api] listening on http://...`
- [ ] Database path confirmed in logs

### 2. Frontend Health Check
```bash
# In browser, visit:
http://localhost:3001/api/health
```
- [ ] Response: `{ ok: true, ... }`

### 3. Public API Verification
Test each content type returns published data only:
```bash
curl http://localhost:3001/api/public/companies
curl http://localhost:3001/api/public/solutions
curl http://localhost:3001/api/public/articles
curl http://localhost:3001/api/public/events
```
- [ ] All return `{ ok: true, items: [...] }`
- [ ] No `submitted_by`, `contact_*`, or `approval_status` fields in response (stripped)

### 4. Admin Authentication
- [ ] Create super_admin user via `/api/auth/register` or admin console
- [ ] Login at `http://localhost:3001/admin.html`
- [ ] Session persists across page navigations
- [ ] Dashboard renders all 14 content type panels

---

## End-to-End Testing

### Homepage & Public Pages
1. [ ] `index.html` loads and renders:
   - [ ] Hero slider (from `/api/public/hero_slides`)
   - [ ] Announcements banner
   - [ ] Featured companies carousel
   - [ ] Upcoming events list
   - [ ] Latest news sidebar

2. [ ] `solutions.html` loads solutions from `/api/public/solutions`

3. [ ] `business.html` loads companies, investors, opportunities from APIs

4. [ ] `academy.html` loads programs and universities

5. [ ] `news.html` loads articles and events

6. [ ] `partners.html` loads partners

7. [ ] All pages include analytics tracking (Network tab shows POST to `/api/analytics/pageview`)

### Detail Pages
1. [ ] `solution.html?id=1` loads via `/api/public/solutions?id=1`
2. [ ] `company.html?id=1` loads via `/api/public/companies?id=1`
3. [ ] `article.html?id=1` loads via `/api/public/articles?id=1`
4. [ ] `event.html?id=1` loads via `/api/public/events?id=1`
5. [ ] `investor.html?id=1` loads via `/api/public/investors?id=1`
6. [ ] `program.html?id=1` loads via `/api/public/programs?id=1`

### Admin CRUD Operations
1. **Create:**
   - [ ] Admin → Content panel → Create new company
   - [ ] Form validates required fields
   - [ ] Submit successful, item appears in list

2. **Edit:**
   - [ ] Click Edit on any item
   - [ ] Modal opens with pre-filled form
   - [ ] Modify fields, save
   - [ ] Changes reflected in dashboard list

3. **Delete:**
   - [ ] Click Delete on any item
   - [ ] Confirmation dialog appears
   - [ ] Confirm deletion
   - [ ] Item removed from list

4. **Publish Toggle:**
   - [ ] Unpublish an item
   - [ ] Verify it disappears from `/api/public/companies` (etc.)
   - [ ] Publish it
   - [ ] Verify it reappears in public API

5. **Approval Workflow (country_rep):**
   - [ ] Create country_rep user assigned to a country
   - [ ] Log in as rep
   - [ ] Create a company (marked pending)
   - [ ] Switch to admin dashboard
   - [ ] Approvals panel shows pending item
   - [ ] Approve it
   - [ ] Rep's item now marked approved

### File Upload
- [ ] Admin → Galleries panel
- [ ] Upload an image file
- [ ] Verify file appears in `public/uploads/`
- [ ] URL returned in admin dashboard points to `/uploads/[filename]`

### Analytics Dashboard
- [ ] Visit 5+ different public pages
- [ ] Admin → Analytics panel shows:
  - [ ] Total pageviews count
  - [ ] Unique pages listed with view counts
  - [ ] Last 30 days data

---

## Deployment to Production

### 1. Environment Variables
```bash
export COOKIE_SECURE=true
export NODE_ENV=production
export HOST=0.0.0.0
export PORT=3001
export SESSION_SECRET=$(openssl rand -base64 32)
export CSRF_SECRET=$(openssl rand -base64 32)
```

### 2. Start Server (via PM2 or systemd)
```bash
pm2 start server/index.js --name wgih-api
# or
systemctl start wgih-api
```

### 3. Verify Live
```bash
curl https://wgih.net/api/health
```
- [ ] Returns 200 OK

### 4. Database Backup
```bash
cp server/data/wgih.db server/data/wgih.db.backup-$(date +%Y%m%d-%H%M%S)
```

### 5. Monitor Logs
```bash
pm2 logs wgih-api
# or
journalctl -u wgih-api -f
```

---

## Troubleshooting

### "No such file or directory: wgih.db"
- [ ] Run `npm run migrate` from server directory
- [ ] Verify `server/data/` directory exists

### Admin dashboard 403 Forbidden
- [ ] Verify user has `role_id = 1` (admin)
- [ ] Check session cookie is present (DevTools → Application → Cookies)

### Public API returns empty items `[]`
- [ ] Verify items have `published = 1` and `approval_status = 'approved'`
- [ ] Check database directly: `sqlite3 data/wgih.db "SELECT * FROM companies WHERE published=1"`

### File upload fails "File type not allowed"
- [ ] Check allowed types in `media.routes.js` line 33
- [ ] Supported: jpg, jpeg, png, gif, webp, pdf, mp4, webm

### Analytics not tracking
- [ ] Verify `analytics.js` is loaded (DevTools → Sources tab)
- [ ] Check Network tab for POST to `/api/analytics/pageview`
- [ ] Verify `analytics` table exists: `sqlite3 data/wgih.db ".tables"`

---

## Post-Deployment

### 1. Create Initial Admin
```bash
# Via API or admin script
curl -X POST http://localhost:3001/api/auth/register \
  -H "Content-Type: application/json" \
  -d '{
    "username": "admin",
    "password": "STRONG_PASSWORD",
    "email": "admin@wgih.net",
    "role_id": 2
  }'
```

### 2. Create Country Representatives
- [ ] One per region (China, India, etc.)
- [ ] Assign `country_id` to their profile
- [ ] Set `role_id = 3` (country_rep)

### 3. Seed Initial Content
- [ ] Upload logos/images for featured items
- [ ] Create 2–3 hero slides via admin
- [ ] Create sample announcements
- [ ] Publish 3–5 companies per region

### 4. Test Admin Approval
- [ ] Have a rep submit content
- [ ] Admin approves it
- [ ] Verify it appears on live site

---

## Rollback Plan

If deployment fails:
1. Stop the server: `pm2 stop wgih-api`
2. Restore backup database: `cp server/data/wgih.db.backup-* server/data/wgih.db`
3. Revert code: `git revert <commit-hash>`
4. Restart: `npm start`

---

## Support Contacts

- **Backend Issues:** Check server logs at `/var/log/wgih-api.log`
- **Database Locks:** Kill hung processes: `lsof +L1 | grep wgih.db`
- **SSL/HTTPS:** Verify certificate chain in nginx config

---

**Next Step:** Run through all checklist items. Contact deployment team if any step fails.
