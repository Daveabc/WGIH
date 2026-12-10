-- WGIH database schema. Idempotent: safe to run repeatedly.
-- Designed to be PostgreSQL-portable: plain types, explicit FKs, no SQLite-only
-- features relied on in application logic.

PRAGMA foreign_keys = ON;

-- ---------- Roles ----------
CREATE TABLE IF NOT EXISTS roles (
  id        INTEGER PRIMARY KEY,
  name      TEXT NOT NULL UNIQUE          -- super_admin | admin | country_rep | member
);

-- ---------- Countries ----------
-- Mirrors the existing content.js country record shape so content can migrate later.
CREATE TABLE IF NOT EXISTS countries (
  id            TEXT PRIMARY KEY,         -- e.g. "ethiopia" (slug, matches content.js ids)
  name          TEXT NOT NULL,
  iso           TEXT,                     -- e.g. "et"
  flag          TEXT,                     -- emoji or code
  city          TEXT,
  intro         TEXT,
  blurb         TEXT,
  phone         TEXT,
  email         TEXT,
  hero          TEXT,                     -- hero image path/url
  rep_user_id   INTEGER,                  -- assigned country representative
  display_order INTEGER NOT NULL DEFAULT 0,
  published     INTEGER NOT NULL DEFAULT 1,
  status        TEXT NOT NULL DEFAULT 'active',  -- active | suspended
  created_at    TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at    TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (rep_user_id) REFERENCES users(id) ON DELETE SET NULL
);

-- ---------- Users ----------
-- email and phone are each optional and unique. A member may register with
-- either one (SQLite treats multiple NULLs as distinct, so many accounts can
-- have NULL email or NULL phone without violating UNIQUE). At least one contact
-- is required — enforced in the application layer.
CREATE TABLE IF NOT EXISTS users (
  id                   INTEGER PRIMARY KEY AUTOINCREMENT,
  username             TEXT NOT NULL UNIQUE,
  email                TEXT UNIQUE,
  phone                TEXT UNIQUE,
  password_hash        TEXT NOT NULL,
  role_id              INTEGER NOT NULL,
  country_id           TEXT,                       -- set for country_rep
  full_name            TEXT,
  status               TEXT NOT NULL DEFAULT 'active',  -- active | suspended | pending
  must_change_password INTEGER NOT NULL DEFAULT 0,
  email_verified       INTEGER NOT NULL DEFAULT 0,
  phone_verified       INTEGER NOT NULL DEFAULT 0,
  created_by           INTEGER,                    -- actor user id (admin-created accounts)
  created_at           TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at           TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (role_id)    REFERENCES roles(id),
  FOREIGN KEY (country_id) REFERENCES countries(id) ON DELETE SET NULL,
  FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS idx_users_role ON users(role_id);
CREATE INDEX IF NOT EXISTS idx_users_country ON users(country_id);

-- ---------- OTP / verification codes ----------
CREATE TABLE IF NOT EXISTS otp_codes (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id     INTEGER NOT NULL,
  purpose     TEXT NOT NULL,              -- verify_email | login_otp | password_reset
  code_hash   TEXT NOT NULL,              -- bcrypt hash of the code (never store plaintext)
  expires_at  TEXT NOT NULL,
  attempts    INTEGER NOT NULL DEFAULT 0,
  consumed_at TEXT,
  created_at  TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_otp_user_purpose ON otp_codes(user_id, purpose);

-- ---------- Audit logs ----------
CREATE TABLE IF NOT EXISTS audit_logs (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  actor_user_id INTEGER,
  action        TEXT NOT NULL,            -- e.g. user.login, user.role_change, admin.suspend
  target_type   TEXT,                     -- e.g. user, country, company
  target_id     TEXT,
  detail        TEXT,                     -- JSON string
  ip            TEXT,
  created_at    TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (actor_user_id) REFERENCES users(id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS idx_audit_actor ON audit_logs(actor_user_id);
CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_logs(created_at);

-- ====================================================================
-- Content tables. Created now so later phases only add routes/UI.
-- Fields mirror the existing content.js record shapes. A `submitted_by`
-- + `country_id` pair lets country reps own their submissions, and
-- `published` / `display_order` drive homepage management.
-- ====================================================================

CREATE TABLE IF NOT EXISTS companies (
  id            TEXT PRIMARY KEY,
  name          TEXT NOT NULL,
  line          TEXT,
  category      TEXT,
  category_id   TEXT,
  country       TEXT,
  iso           TEXT,
  flag          TEXT,
  image         TEXT,
  intro         TEXT,
  capacity      TEXT,
  contact_person TEXT,
  contact_phone  TEXT,
  contact_email  TEXT,
  contact_wechat TEXT,
  contact_address TEXT,
  price         TEXT,
  country_id    TEXT,
  submitted_by  INTEGER,
  approval_status TEXT NOT NULL DEFAULT 'approved',  -- draft | pending | approved | rejected
  published     INTEGER NOT NULL DEFAULT 1,
  display_order INTEGER NOT NULL DEFAULT 0,
  created_at    TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at    TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (country_id)   REFERENCES countries(id) ON DELETE SET NULL,
  FOREIGN KEY (submitted_by) REFERENCES users(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS investors (
  id            TEXT PRIMARY KEY,
  name          TEXT NOT NULL,
  headline      TEXT,
  country       TEXT,
  photo         TEXT,
  background    TEXT,
  budget_range  TEXT,
  submitted_by  INTEGER,
  published     INTEGER NOT NULL DEFAULT 1,
  display_order INTEGER NOT NULL DEFAULT 0,
  created_at    TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at    TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (submitted_by) REFERENCES users(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS programs (
  id            TEXT PRIMARY KEY,
  title         TEXT NOT NULL,
  summary       TEXT,
  organizer     TEXT,
  dates         TEXT,
  country       TEXT,
  mode          TEXT,
  funding       TEXT,
  image         TEXT,
  description   TEXT,
  link          TEXT,
  featured      INTEGER NOT NULL DEFAULT 0,
  published     INTEGER NOT NULL DEFAULT 1,
  display_order INTEGER NOT NULL DEFAULT 0,
  created_at    TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS events (
  id            TEXT PRIMARY KEY,
  title         TEXT NOT NULL,
  date          TEXT,
  where_text    TEXT,
  status        TEXT,
  image         TEXT,
  summary       TEXT,
  description   TEXT,
  link          TEXT,
  featured      INTEGER NOT NULL DEFAULT 0,
  published     INTEGER NOT NULL DEFAULT 1,
  display_order INTEGER NOT NULL DEFAULT 0,
  created_at    TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS articles (
  id            TEXT PRIMARY KEY,
  title         TEXT NOT NULL,
  headline      TEXT,
  cat           TEXT,
  date          TEXT,
  image         TEXT,
  body          TEXT,                     -- JSON array of paragraphs
  link          TEXT,
  featured      INTEGER NOT NULL DEFAULT 0,
  country_id    TEXT,
  submitted_by  INTEGER,
  published     INTEGER NOT NULL DEFAULT 1,
  display_order INTEGER NOT NULL DEFAULT 0,
  created_at    TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at    TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (country_id)   REFERENCES countries(id) ON DELETE SET NULL,
  FOREIGN KEY (submitted_by) REFERENCES users(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS announcements (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  title         TEXT NOT NULL,
  body          TEXT,
  link          TEXT,
  starts_at     TEXT,
  ends_at       TEXT,
  published     INTEGER NOT NULL DEFAULT 1,
  display_order INTEGER NOT NULL DEFAULT 0,
  created_at    TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS galleries (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  title         TEXT,
  image         TEXT NOT NULL,
  caption       TEXT,
  kind          TEXT NOT NULL DEFAULT 'image',
  country_id    TEXT,
  submitted_by  INTEGER,
  published     INTEGER NOT NULL DEFAULT 1,
  display_order INTEGER NOT NULL DEFAULT 0,
  created_at    TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (country_id)   REFERENCES countries(id) ON DELETE SET NULL,
  FOREIGN KEY (submitted_by) REFERENCES users(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS opportunities (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  title         TEXT NOT NULL,
  role          TEXT,
  where_text    TEXT,
  need          TEXT,
  country_id    TEXT,
  submitted_by  INTEGER,
  published     INTEGER NOT NULL DEFAULT 1,
  display_order INTEGER NOT NULL DEFAULT 0,
  created_at    TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at    TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (country_id)   REFERENCES countries(id) ON DELETE SET NULL,
  FOREIGN KEY (submitted_by) REFERENCES users(id) ON DELETE SET NULL
);

-- Solutions: space & geospatial solutions like Satellite, Surveying, Disaster, etc.
CREATE TABLE IF NOT EXISTS solutions (
  id            TEXT PRIMARY KEY,                -- e.g. "satellite", "surveying"
  title         TEXT NOT NULL,
  group_key     TEXT,                            -- e.g. "service", "solution"
  sector        TEXT,                            -- e.g. "Earth observation"
  image         TEXT,                            -- hero/detail image
  icon          TEXT,                            -- Font Awesome icon class
  tagline       TEXT,
  banner        TEXT,
  problem       TEXT,
  workflow      TEXT,                            -- JSON array of workflow steps
  data          TEXT,                            -- JSON array of data types
  software      TEXT,                            -- JSON array of software items
  hardware      TEXT,                            -- JSON array of hardware items
  outputs       TEXT,                            -- JSON array of output types
  benefits      TEXT,                            -- JSON array of benefits
  scenarios     TEXT,                            -- JSON array of scenario objects
  gallery       TEXT,                            -- JSON array of image URLs
  cases         TEXT,                            -- JSON array of case study objects
  stats         TEXT,                            -- JSON array of stat objects
  implementation TEXT,                           -- Implementation notes
  approval_status TEXT NOT NULL DEFAULT 'approved',
  published     INTEGER NOT NULL DEFAULT 1,
  display_order INTEGER NOT NULL DEFAULT 0,
  created_at    TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Universities: training programs and academy offerings
CREATE TABLE IF NOT EXISTS universities (
  id            TEXT PRIMARY KEY,                -- e.g. "bootcamp-geo"
  name          TEXT NOT NULL,                   -- e.g. "GEOSPATIAL BOOTCAMP"
  country       TEXT,
  level         TEXT,                            -- e.g. "postgraduate", "professional"
  mode          TEXT,                            -- e.g. "online", "hybrid", "in-person"
  start_date    TEXT,
  end_date      TEXT,
  duration      TEXT,                            -- e.g. "12 weeks"
  capacity      TEXT,
  image         TEXT,
  intro         TEXT,
  content       TEXT,                            -- JSON array of course/module objects
  admission     TEXT,                            -- Admission requirements
  outcomes      TEXT,                            -- JSON array of learning outcomes
  cost          TEXT,                            -- Cost/scholarship info
  contact_name  TEXT,
  contact_email TEXT,
  contact_phone TEXT,
  approval_status TEXT NOT NULL DEFAULT 'approved',
  published     INTEGER NOT NULL DEFAULT 1,
  display_order INTEGER NOT NULL DEFAULT 0,
  created_at    TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Ventures: projects, partnerships, and collaborative initiatives
CREATE TABLE IF NOT EXISTS ventures (
  id            TEXT PRIMARY KEY,                -- e.g. "venture-001"
  title         TEXT NOT NULL,
  description   TEXT,
  category      TEXT,                            -- e.g. "infrastructure", "data"
  status        TEXT,                            -- e.g. "planning", "active", "completed"
  start_date    TEXT,
  end_date      TEXT,
  partners      TEXT,                            -- JSON array of partner orgs
  regions       TEXT,                            -- JSON array of regions/countries
  budget        TEXT,
  funding_sources TEXT,                          -- JSON array of funding sources
  image         TEXT,
  logo          TEXT,
  website       TEXT,
  contact_name  TEXT,
  contact_email TEXT,
  approval_status TEXT NOT NULL DEFAULT 'approved',
  published     INTEGER NOT NULL DEFAULT 1,
  display_order INTEGER NOT NULL DEFAULT 0,
  created_at    TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Visitor & page-view analytics
CREATE TABLE IF NOT EXISTS analytics (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  page      TEXT NOT NULL,
  referrer  TEXT,
  user_agent TEXT,
  ip        TEXT,
  timestamp TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_analytics_page ON analytics(page);
CREATE INDEX IF NOT EXISTS idx_analytics_timestamp ON analytics(timestamp);

-- Drives homepage section visibility and ordering.
CREATE TABLE IF NOT EXISTS homepage_sections (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  section_key   TEXT NOT NULL UNIQUE,     -- hero | news | announcements | gallery | companies | investors | programs | events | opportunities
  title         TEXT,
  visible       INTEGER NOT NULL DEFAULT 1,
  display_order INTEGER NOT NULL DEFAULT 0,
  config        TEXT,                      -- JSON for section-specific settings
  updated_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Hero slider slides (homepage banner management).
CREATE TABLE IF NOT EXISTS hero_slides (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  image         TEXT NOT NULL,
  heading       TEXT,
  subheading    TEXT,
  description   TEXT,
  primary_label TEXT,
  primary_href  TEXT,
  secondary_label TEXT,
  secondary_href  TEXT,
  published     INTEGER NOT NULL DEFAULT 1,
  display_order INTEGER NOT NULL DEFAULT 0,
  created_at    TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS applications (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  kind          TEXT NOT NULL,            -- assist | request | rep_contact | program
  name          TEXT,
  email         TEXT,
  org           TEXT,
  message       TEXT,
  ref_type      TEXT,
  ref_id        TEXT,
  country_id    TEXT,
  handled       INTEGER NOT NULL DEFAULT 0,
  created_at    TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (country_id) REFERENCES countries(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS notifications (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id       INTEGER NOT NULL,
  title         TEXT NOT NULL,
  body          TEXT,
  read_at       TEXT,
  created_at    TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS partners (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  name          TEXT NOT NULL,
  logo          TEXT,
  url           TEXT,
  category      TEXT,
  description   TEXT,
  published     INTEGER NOT NULL DEFAULT 1,
  display_order INTEGER NOT NULL DEFAULT 0,
  created_at    TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Media library. File bytes live on disk (MEDIA_DIR or the existing site tree
-- for imported assets), never inside SQLite. source_path is set for imported
-- static files and is unique so repeated imports do not duplicate rows.
CREATE TABLE IF NOT EXISTS media (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  original_name TEXT NOT NULL,
  stored_name   TEXT NOT NULL,
  storage       TEXT NOT NULL DEFAULT 'upload',  -- upload | static
  mime          TEXT NOT NULL,
  ext           TEXT NOT NULL,
  size          INTEGER NOT NULL DEFAULT 0,
  category      TEXT NOT NULL DEFAULT 'general',
  alt_text      TEXT,
  visibility    TEXT NOT NULL DEFAULT 'public',  -- public | private
  source_path   TEXT UNIQUE,
  public_url    TEXT NOT NULL,
  uploaded_by   INTEGER,
  created_at    TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at    TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (uploaded_by) REFERENCES users(id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS idx_media_category ON media(category);
CREATE INDEX IF NOT EXISTS idx_media_url ON media(public_url);

CREATE TABLE IF NOT EXISTS content_attachments (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  content_type  TEXT NOT NULL,
  content_id    TEXT NOT NULL,
  media_id      INTEGER NOT NULL,
  title         TEXT,
  description   TEXT,
  downloadable  INTEGER NOT NULL DEFAULT 1,
  display_order INTEGER NOT NULL DEFAULT 0,
  created_at    TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (media_id) REFERENCES media(id) ON DELETE RESTRICT
);
CREATE INDEX IF NOT EXISTS idx_attach_content ON content_attachments(content_type, content_id);
