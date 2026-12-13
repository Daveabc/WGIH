# WGIH Solutions Catalogue — implementation notes

This change adds a starter catalogue of **175 geospatial and space-technology solutions in 12 categories**.

## What changed

- `data/solutions-catalog.json` is the reviewed, idempotent starter data source.
- `server/src/db/seed-solutions-catalog.js` inserts missing solution IDs only. It never overwrites existing records and requires an explicit `DB_PATH`.
- `server/src/content/contentTypes.js` already defines the `solutions` CMS content type and its schema; the CMS now exposes it through the existing generic content manager.
- `admin-cms.js` adds category selection and editable solution fields, including JSON arrays for workflow, data, software, hardware, outputs, benefits, scenarios, gallery, case studies and statistics.
- `public.routes.js` supports public solution lookup by ID and category.
- `solution-catalog.js` loads only published database records and preserves the existing Solutions page hero/tabs/design. It does not fall back to illustrative `content.js` solution records.
- `pages.js` loads solution detail pages from the public API and renders the existing detailed WGIH layout, including technology/data and implementation sections.

## Database safety

The production database is not changed by this source patch. The deployment workflow must continue to skip migrations.

The schema-only migration creates missing CMS tables and adds missing columns; it does not import catalogue records. Before running it against any important database, create and verify a consistent SQLite backup. Test against a copy first.

From the `server` directory, the explicit commands are:

```bash
DB_PATH=/absolute/path/to/wgih.db npm run migrate:schema-only
DB_PATH=/absolute/path/to/wgih.db npm run seed:solutions
```

Do not use `npm run migrate` for this repair: the general migration path can import illustrative/sample content. Do not run either command against production until the database backup, schema-only output and exact deployment plan have been reviewed and explicitly approved.

## Validation performed on this source patch

- 175 unique solution records and 12 categories verified from the JSON catalogue.
- All 175 records inserted successfully into an in-memory SQLite database created from the supplied `schema.sql`; all were published/approved by schema defaults.
- JavaScript syntax checks and JSON/package parsing checks are run before packaging.
- Full application/runtime tests require installing the project's dependencies; this archive does not include `node_modules`.
