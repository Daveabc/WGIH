# Nginx: raise the upload limit for the Media Library

**Why:** nginx rejects any request body larger than `client_max_body_size` (default **1 MB**) with `413 Request Entity Too Large`
*before* it reaches the API, so photographs, PDFs and videos fail to upload. The API's own limits are 10 MB images, 2 MB SVG,
30 MB documents, 150 MB video (see `server/src/services/media.service.js`). The proxy limit must be at least the largest of them.

**Exact change** (one place — the `/api/` proxy location of the wgih.net server block; find the file with
`sudo grep -rn "location /api" /etc/nginx`):

```nginx
location /api/ {
    # ... existing proxy_pass http://127.0.0.1:3001; and proxy_set_header lines stay as they are ...
    client_max_body_size   160m;      # 150 MB video + multipart overhead
    client_body_timeout    300s;      # slow connections uploading video
    proxy_read_timeout     300s;
    proxy_send_timeout     300s;
}
```

Apply it:

```bash
sudo cp /etc/nginx/<that-file> ~/backups/nginx-wgih-$(date +%Y%m%d).conf   # backup first
sudo nginx -t && sudo systemctl reload nginx                                  # test, then reload (no downtime)
```

Verify: upload a 5 MB PDF in Admin → Media Library (before the change it fails with 413).

## Other server notes (no nginx change needed)
- Uploaded files are stored in `/opt/wgih-api/data/media` (outside the web root, outside SQLite). That folder is under `data/`, which the
  deploy workflow already excludes from `rsync --delete`, so deploys never remove uploads. Do **not** add an nginx `location`/`alias` for it —
  files are served only through `/api/files/…` so private documents stay protected.
- Existing site assets (`/images/…`) remain served by nginx exactly as before.
- Optional `.env` entries: `MEDIA_DIR=/opt/wgih-api/data/media` (default), `STATIC_ROOT=/var/www/wgih` (where the migration finds existing images).
- The deploy already runs `npm run migrate`; the CMS migration takes a verified backup in `/opt/wgih-api/data/backups/` first.
