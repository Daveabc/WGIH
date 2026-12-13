/**
 * CMS admin module — Media Library, reusable media picker, generic content manager
 * (slider, news, programs, events, companies, training, gallery, partners…),
 * country/representative manager, homepage sections and document attachments.
 * Loaded after admin.js; takes over the panels it manages. All writes send a CSRF token.
 */
(function () {
  'use strict';
  const API_BASE = '/api';
  let csrf = null;
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  // One click handler per panel: panels are re-rendered on every visit, so listeners must not stack.
  const bind = (el, fn) => { if (el._cmsClick) el.removeEventListener('click', el._cmsClick); el._cmsClick = fn; el.addEventListener('click', fn); };
  const $ = (s, r) => (r || document).querySelector(s);
  const toast = (m, bad) => { const el = $('[data-msg]'); if (el) { el.textContent = m; el.className = 'dash-msg ' + (bad ? 'error' : 'success'); setTimeout(() => { el.textContent = ''; }, 5000); } };
  const fmtSize = (n) => (n > 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB');
  const CATS = ['representatives', 'news', 'events', 'programs', 'training', 'companies', 'partners', 'gallery', 'banners', 'documents', 'general'];
  const mediaUrl = (u) => (u && !/^(https?:|\/)/.test(u) ? '/' + u : u);

  async function token() { if (!csrf) csrf = (await (await fetch(API_BASE + '/csrf-token', { credentials: 'include' })).json()).csrfToken; return csrf; }
  async function api(method, url, body) {
    const h = {}; let b;
    if (method !== 'GET') h['x-csrf-token'] = await token();
    if (body instanceof FormData) b = body; else if (body) { h['content-type'] = 'application/json'; b = JSON.stringify(body); }
    const r = await fetch(API_BASE + url, { method, headers: h, body: b, credentials: 'include' });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { const e = new Error(j.message || 'Request failed (' + r.status + ')'); e.status = r.status; e.data = j; throw e; }
    return j;
  }
  // Upload with progress (XHR) -> resolves {items, errors}
  async function upload(url, files, extra, onProgress, field) {
    const fd = new FormData();
    [...files].forEach((f) => fd.append(field || 'files', f));
    Object.entries(extra || {}).forEach(([k, v]) => fd.append(k, v));
    const t = await token();
    return new Promise((resolve, reject) => {
      const x = new XMLHttpRequest(); x.open('POST', API_BASE + url); x.withCredentials = true; x.setRequestHeader('x-csrf-token', t);
      x.upload.onprogress = (e) => e.lengthComputable && onProgress && onProgress(Math.round((e.loaded / e.total) * 100));
      x.onload = () => { let j = {}; try { j = JSON.parse(x.responseText); } catch (_) { /* non-json */ } if (x.status < 300) resolve(j); else { const e = new Error((j.errors && j.errors.map((i) => i.name + ': ' + i.message).join(' | ')) || j.message || 'Upload failed'); e.data = j; reject(e); } };
      x.onerror = () => reject(new Error('Network error during upload.'));
      x.send(fd);
    });
  }

  function overlay(html, wide) {
    const o = document.createElement('div'); o.setAttribute('data-cms-overlay', '1');
    o.style.cssText = 'position:fixed;inset:0;background:rgba(10,30,26,.55);z-index:10000;display:flex;align-items:flex-start;justify-content:center;overflow:auto;padding:30px 12px';
    o.innerHTML = `<div style="background:#fff;border-radius:14px;padding:20px;width:100%;max-width:${wide ? 980 : 640}px;box-shadow:0 20px 60px rgba(0,0,0,.3)">${html}</div>`;
    o.addEventListener('mousedown', (e) => { if (e.target === o) o.remove(); });
    document.body.appendChild(o); o.close = () => o.remove(); return o;
  }

  function thumb(m) {
    const u = mediaUrl(m.url || m.public_url);
    if (/^image\//.test(m.mime)) return `<img src="${esc(u)}" alt="${esc(m.alt_text || m.original_name)}" loading="lazy" style="width:100%;height:110px;object-fit:cover;background:#eef4f2">`;
    if (/^video\//.test(m.mime)) return '<div style="height:110px;display:flex;align-items:center;justify-content:center;background:#10312b;color:#fff;font-size:30px"><i class="fas fa-film"></i></div>';
    const icon = m.ext === 'pdf' ? 'fa-file-pdf' : /docx?/.test(m.ext) ? 'fa-file-word' : /xlsx?/.test(m.ext) ? 'fa-file-excel' : /pptx?/.test(m.ext) ? 'fa-file-powerpoint' : 'fa-file';
    return `<div style="height:110px;display:flex;align-items:center;justify-content:center;background:#eef4f2;color:#0b6b5a;font-size:38px"><i class="fas ${icon}"></i></div>`;
  }
  function mediaCard(m) {
    return `<div class="mcard" data-mid="${m.id}" style="border:1px solid #d6e3df;border-radius:10px;overflow:hidden;cursor:pointer;background:#fff">${thumb(m)}
      <div style="padding:6px 8px;font-size:12px"><div style="font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis" title="${esc(m.original_name)}">${esc(m.original_name)}</div>
      <div style="color:#5a726c">${esc(m.ext.toUpperCase())} · ${fmtSize(m.size)} · ${esc(m.category)}${m.visibility === 'private' ? ' · 🔒' : ''}</div>
      <div style="color:#8aa09a">${esc((m.created_at || '').slice(0, 10))}</div></div></div>`;
  }
  function mediaBrowser(host, { kind, onSelect, canEdit }) {
    const state = { q: '', category: 'all', kind: kind || '', offset: 0 };
    host.innerHTML = `<div style="display:flex;flex-wrap:wrap;gap:8px;margin-bottom:10px">
      <input data-q placeholder="Search file name…" style="flex:1;min-width:160px">
      <select data-cat><option value="all">All categories</option>${CATS.map((c) => `<option value="${c}">${c[0].toUpperCase() + c.slice(1)}</option>`).join('')}</select>
      <select data-kind><option value="">All types</option><option value="image">Images</option><option value="video">Videos</option><option value="document">Documents</option></select>
      <label class="dbtn dbtn-green" style="cursor:pointer"><i class="fas fa-upload"></i> Upload<input data-file type="file" multiple hidden accept=".jpg,.jpeg,.png,.webp,.gif,.svg,.mp4,.webm,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx"></label></div>
      <div data-prog style="display:none;height:8px;background:#e3eeea;border-radius:4px;margin-bottom:8px"><div style="height:8px;width:0;background:#0b6b5a;border-radius:4px"></div></div>
      <div data-err style="color:#b3261e;font-size:13px;margin-bottom:6px"></div>
      <div data-grid style="display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:10px"></div><div data-more style="text-align:center;margin-top:10px"></div>`;
    $('[data-kind]', host).value = state.kind;
    let items = []; let seq = 0;
    async function load(reset) {
      const my = ++seq; // ignore out-of-order responses (fast typing / quick filter changes)
      if (reset) { state.offset = 0; items = []; }
      const qs = new URLSearchParams({ q: state.q, category: state.category, kind: state.kind, offset: state.offset, limit: 60 });
      try {
        const d = await api('GET', '/media?' + qs); if (my !== seq) return; items = items.concat(d.items); state.offset = items.length;
        $('[data-grid]', host).innerHTML = items.map(mediaCard).join('') || '<p class="empty">No files match.</p>';
        $('[data-more]', host).innerHTML = items.length < d.total ? '<button class="dbtn dbtn-ghost" data-loadmore>Load more</button>' : `<small style="color:#5a726c">${d.total} file(s)</small>`;
      } catch (e) { $('[data-grid]', host).innerHTML = `<p class="empty">${esc(e.message)}</p>`; }
    }
    let tm; $('[data-q]', host).addEventListener('input', (e) => { clearTimeout(tm); tm = setTimeout(() => { state.q = e.target.value; load(true); }, 250); });
    $('[data-cat]', host).addEventListener('change', (e) => { state.category = e.target.value; load(true); });
    $('[data-kind]', host).addEventListener('change', (e) => { state.kind = e.target.value; load(true); });
    host.addEventListener('click', (e) => {
      if (e.target.closest('[data-loadmore]')) return load(false);
      const c = e.target.closest('.mcard'); if (c) onSelect(items.find((m) => String(m.id) === c.dataset.mid), () => load(true));
    });
    $('[data-file]', host).addEventListener('change', async (e) => {
      const files = e.target.files; if (!files.length) return;
      const bar = $('[data-prog]', host); const fill = bar.firstElementChild; bar.style.display = 'block'; fill.style.width = '0'; $('[data-err]', host).textContent = '';
      try {
        const cat = state.category !== 'all' ? state.category : '';
        const r = await upload('/media', files, cat ? { category: cat } : {}, (p) => { fill.style.width = p + '%'; });
        if (r.errors && r.errors.length) $('[data-err]', host).textContent = r.errors.map((i) => i.name + ': ' + i.message).join(' | ');
        toast(r.items.length + ' file(s) uploaded.');
        if (!canEdit && r.items.length === 1 && !(r.errors && r.errors.length)) { onSelect(r.items[0]); return; }
      } catch (er) { $('[data-err]', host).textContent = er.message; }
      bar.style.display = 'none'; e.target.value = ''; load(true);
    });
    load(true);
  }

  /** Reusable picker. kind: 'image'|'video'|'document'|''. cb(media). Uploading inside it selects the new file. */
  function pickMedia(kind, cb) {
    const o = overlay('<h3 style="margin-top:0">Select from Media Library</h3><div data-host></div>', true);
    mediaBrowser($('[data-host]', o), { kind, onSelect: (m) => { if (m) { o.close(); cb(m); } } });
  }

  function mediaDetail(m, reload) {
    const o = overlay(`<h3 style="margin-top:0">${esc(m.original_name)}</h3>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:16px"><div>${/^image\//.test(m.mime) ? `<img src="${esc(mediaUrl(m.url))}" style="max-width:100%;border-radius:8px">` : /^video\//.test(m.mime) ? `<video src="${esc(mediaUrl(m.url))}" controls style="max-width:100%"></video>` : thumb(m)}
      <p style="font-size:12px;word-break:break-all"><b>URL:</b> ${esc(m.url)}<br>${esc(m.mime)} · ${fmtSize(m.size)} · uploaded ${esc((m.created_at || '').slice(0, 10))}<br>${m.storage === 'static' ? 'Existing site asset (file kept in place)' : 'Stored in secure media storage'}</p></div>
      <form class="dash-form" data-f><label>Display name</label><input name="original_name" value="${esc(m.original_name)}"><label>Alt text / description</label><input name="alt_text" value="${esc(m.alt_text || '')}">
      <label>Category</label><select name="category">${CATS.map((c) => `<option ${c === m.category ? 'selected' : ''}>${c}</option>`).join('')}</select>
      <label>Visibility</label><select name="visibility"><option value="public" ${m.visibility === 'public' ? 'selected' : ''}>Public</option><option value="private" ${m.visibility === 'private' ? 'selected' : ''}>Private (login required)</option></select>
      <div data-refs style="font-size:12px;margin:8px 0;color:#5a726c">Checking usage…</div>
      <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="dbtn dbtn-green" type="submit">Save</button>
      <label class="dbtn dbtn-ghost" style="cursor:pointer">Replace file<input data-rep type="file" hidden></label>
      <button class="dbtn dbtn-red" type="button" data-del>Delete</button></div></form></div>`, true);
    api('GET', `/media/${m.id}/references`).then((d) => { $('[data-refs]', o).innerHTML = d.references.length ? `<b style="color:#b3261e">Used in ${d.references.length} place(s):</b> ${d.references.slice(0, 8).map((r) => esc(r.table + '#' + r.id)).join(', ')}` : 'Not used anywhere.'; }).catch(() => {});
    $('[data-f]', o).addEventListener('submit', async (e) => { e.preventDefault(); try { await api('PATCH', '/media/' + m.id, Object.fromEntries(new FormData(e.target))); toast('Saved.'); o.close(); reload(); } catch (er) { toast(er.message, true); } });
    $('[data-rep]', o).addEventListener('change', async (e) => {
      if (!e.target.files[0]) return; if (!confirm('Replace this file? Every page using it will show the new file.')) return;
      try { const r = await upload(`/media/${m.id}/replace`, [e.target.files[0]], {}, null, 'file'); toast(`Replaced. ${r.rewritten} reference(s) updated.`); o.close(); reload(); } catch (er) { toast(er.message, true); }
    });
    $('[data-del]', o).addEventListener('click', async () => {
      try { if (!confirm('Delete this file?')) return; await api('DELETE', '/media/' + m.id); toast('Deleted.'); o.close(); reload(); }
      catch (er) {
        if (er.status === 409) { if (confirm(er.message + '\n\nDelete anyway? Content using it will lose its image/file.')) { await api('DELETE', `/media/${m.id}?force=1`); toast('Deleted.'); o.close(); reload(); } }
        else toast(er.message, true);
      }
    });
  }

  // "Choose / upload" button beside every image-type input (admin and representative forms).
  const MEDIA_FIELDS = { image: 'image', logo: 'image', photo: 'image', hero: 'image', rep_photo: 'image', banner: 'image' };
  function enhanceMediaInputs(root) {
    root.querySelectorAll('input[name]').forEach((inp) => {
      const kind = MEDIA_FIELDS[inp.name]; if (!kind || inp.dataset.mediaEnh) return; inp.dataset.mediaEnh = '1';
      const bar = document.createElement('div'); bar.style.cssText = 'display:flex;gap:6px;align-items:center;margin:4px 0 8px';
      bar.innerHTML = '<button type="button" class="dbtn dbtn-ghost dbtn-sm"><i class="fas fa-images"></i> Choose / upload</button><button type="button" class="dbtn dbtn-ghost dbtn-sm" data-clear>Clear</button><img style="height:42px;border-radius:6px;display:none">';
      inp.insertAdjacentElement('afterend', bar); const img = bar.querySelector('img');
      const show = () => { if (inp.value) { img.src = mediaUrl(inp.value); img.style.display = 'inline'; } else img.style.display = 'none'; };
      bar.firstElementChild.addEventListener('click', () => pickMedia(kind, (m) => { inp.value = m.url; show(); }));
      bar.querySelector('[data-clear]').addEventListener('click', () => { inp.value = ''; show(); }); inp.addEventListener('input', show); show();
    });
  }

  // Documents attached to a record: upload/select, title, description, public-download flag, replace, remove.
  function attachmentsEditor(host, type, id) {
    async function draw() {
      const d = await api('GET', `/attachments/${type}/${encodeURIComponent(id)}`);
      host.innerHTML = `<h4 style="margin:16px 0 6px">Documents &amp; attachments</h4>${d.items.map((a) => `<div data-att="${a.id}" style="border:1px solid #d6e3df;border-radius:8px;padding:8px;margin-bottom:6px;font-size:13px">
        <input data-t value="${esc(a.title || '')}" placeholder="Displayed title"> <input data-d value="${esc(a.description || '')}" placeholder="Short description">
        <div style="display:flex;gap:10px;align-items:center;margin-top:4px;flex-wrap:wrap"><span>${esc(a.ext.toUpperCase())} · ${fmtSize(a.size)}${a.visibility === 'private' ? ' · 🔒 private file' : ''}</span>
        <label><input type="checkbox" data-dl ${a.downloadable ? 'checked' : ''}> Publicly downloadable</label>
        <button type="button" class="dbtn dbtn-ghost dbtn-sm" data-save>Save</button><button type="button" class="dbtn dbtn-ghost dbtn-sm" data-swap>Replace</button><button type="button" class="dbtn dbtn-red dbtn-sm" data-rm>Remove</button></div></div>`).join('') || '<p class="empty" style="margin:0">No documents attached.</p>'}
        <button type="button" class="dbtn dbtn-green dbtn-sm" data-add><i class="fas fa-paperclip"></i> Attach document (upload or choose)</button>`;
    }
    host.addEventListener('click', async (e) => {
      const row = e.target.closest('[data-att]'); const aid = row && row.dataset.att;
      try {
        if (e.target.closest('[data-add]')) pickMedia('document', async (m) => { await api('POST', `/attachments/${type}/${encodeURIComponent(id)}`, { media_id: m.id }); draw(); });
        else if (e.target.closest('[data-save]')) { await api('PATCH', '/attachments/item/' + aid, { title: $('[data-t]', row).value, description: $('[data-d]', row).value, downloadable: $('[data-dl]', row).checked }); toast('Attachment saved.'); }
        else if (e.target.closest('[data-swap]')) pickMedia('document', async (m) => { await api('PATCH', '/attachments/item/' + aid, { media_id: m.id }); draw(); });
        else if (e.target.closest('[data-rm]')) { if (confirm('Remove this attachment? The file stays in the Media Library.')) { await api('DELETE', '/attachments/item/' + aid); draw(); } }
      } catch (er) { toast(er.message, true); }
    });
    draw().catch((e) => { host.innerHTML = `<p class="empty">${esc(e.message)}</p>`; });
  }

  const T = (name, label, kind, options) => ({ name, label, kind: kind || 'text', options: options || [] });
  const TYPES = {
    hero_slides: { title: 'Homepage Slider', one: 'slide', key: 'heading', img: 'image', slider: true, fields: [T('image', 'Banner image'), T('heading', 'Heading'), T('subheading', 'Subtitle'), T('description', 'Description', 'area'), T('primary_label', 'Primary button text'), T('primary_href', 'Primary button link'), T('secondary_label', 'Secondary button text'), T('secondary_href', 'Secondary button link')] },
    articles: { title: 'News', one: 'news item', key: 'title', img: 'image', att: true, feat: true, fields: [T('title', 'Title'), T('headline', 'Headline'), T('cat', 'Category'), T('date', 'Date', 'date'), T('image', 'Photograph'), T('body', 'Description / body', 'area'), T('link', 'Link')] },
    programs: { title: 'Programs', one: 'program', key: 'title', img: 'image', att: true, feat: true, fields: [T('title', 'Program name'), T('summary', 'Summary', 'area'), T('description', 'Description', 'area'), T('organizer', 'Organizer'), T('dates', 'Dates'), T('mode', 'Mode'), T('funding', 'Funding'), T('image', 'Banner / photograph'), T('link', 'Link')] },
    events: { title: 'Events', one: 'event', key: 'title', img: 'image', att: true, feat: true, fields: [T('title', 'Title'), T('date', 'Date'), T('where_text', 'Location'), T('status', 'Status'), T('image', 'Photograph / poster'), T('summary', 'Summary', 'area'), T('description', 'Description', 'area'), T('link', 'Link')] },
    companies: { title: 'Companies', one: 'company', key: 'name', img: 'image', att: true, feat: true, fields: [T('name', 'Company name'), T('line', 'Tagline'), T('category', 'Category'), T('logo', 'Logo (shown in the homepage carousel)'), T('image', 'Photograph'), T('intro', 'Description', 'area'), T('website', 'Website link'), T('contact_person', 'Contact person'), T('contact_email', 'Contact email'), T('contact_phone', 'Contact phone')] },
    universities: { title: 'Training', one: 'training', key: 'name', img: 'image', att: true, feat: true, fields: [T('name', 'Title'), T('country', 'Country'), T('level', 'Level'), T('start_date', 'Start date', 'date'), T('end_date', 'End date', 'date'), T('image', 'Banner / photograph'), T('intro', 'Description', 'area'), T('registration_link', 'Registration link'), T('link', 'Link')] },
    galleries: { title: 'Gallery', one: 'gallery item', key: 'title', img: 'image', fields: [T('title', 'Title'), T('image', 'Photograph / video'), T('caption', 'Caption'), T('kind', 'Kind (image or video)')] },
    partners: { title: 'Partners', one: 'partner', key: 'name', img: 'logo', fields: [T('name', 'Partner name'), T('logo', 'Logo'), T('url', 'Website link'), T('category', 'Category'), T('description', 'Description', 'area')] },
    solutions: { title: 'Geospatial Solutions Catalogue', one: 'solution', key: 'title', img: 'image', fields: [T('title', 'Solution title'), T('group_key', 'Category', 'select', [['satellite-earth-observation','Satellite and Earth Observation'],['gis-geospatial-information','GIS and Geospatial Information'],['gnss-positioning-navigation','GNSS, Positioning and Navigation'],['agriculture-food-security','Agriculture and Food Security'],['climate-environment','Climate, Environment and Natural Resources'],['urban-infrastructure','Urban Development and Infrastructure'],['geoai-analytics','Artificial Intelligence and Geospatial Analytics'],['surveying-mapping-geodesy','Surveying, Mapping and Geodesy'],['space-technology-ground-stations','Satellite Ground Stations and Space Technology'],['water-mining-energy-industry','Water, Mining, Energy and Industry'],['government-social-development','Government and Social Development'],['geospatial-platforms-data-services','Geospatial Platforms and Data Services']]), T('sector', 'Category display name'), T('tagline', 'Short description', 'area'), T('problem', 'Challenge addressed', 'area'), T('image', 'Main image'), T('banner', 'Banner image'), T('icon', 'Font Awesome icon class'), T('workflow', 'Workflow steps (JSON array)', 'json'), T('data', 'Data requirements (JSON array)', 'json'), T('software', 'Software (JSON array)', 'json'), T('hardware', 'Hardware (JSON array)', 'json'), T('outputs', 'Outputs (JSON array)', 'json'), T('benefits', 'Benefits (JSON array)', 'json'), T('scenarios', 'Application scenarios (JSON array)', 'json'), T('gallery', 'Gallery image URLs (JSON array)', 'json'), T('cases', 'Case studies (JSON array)', 'json'), T('stats', 'Key statistics (JSON array)', 'json'), T('implementation', 'Implementation notes', 'area')] },
    countries: { title: 'Country Offices', one: 'country', key: 'name', img: 'hero', noadd: true, fields: [T('name', 'Country name'), T('iso', 'ISO code (2-letter)'), T('flag', 'Flag emoji'), T('city', 'Capital / city'), T('hero', 'Hero image'), T('intro', 'Introduction', 'area'), T('blurb', 'Short tagline', 'area'), T('phone', 'Office phone'), T('email', 'Office email'), T('rep_name', 'Representative name'), T('rep_title', 'Representative title'), T('rep_photo', 'Representative photo (image path)'), T('rep_bio', 'Representative bio', 'area'), T('rep_email', 'Representative email'), T('rep_phone', 'Representative phone'), T('map_x', 'Map pin X (e.g. 58%)'), T('map_y', 'Map pin Y (e.g. 46%)')] },
    ventures: { title: 'Ventures & Initiatives', one: 'venture', key: 'title', img: 'image', fields: [T('title', 'Title'), T('description', 'Description', 'area'), T('category', 'Category'), T('status', 'Status'), T('start_date', 'Start date', 'date'), T('end_date', 'End date', 'date'), T('image', 'Banner image'), T('website', 'Website'), T('contact_name', 'Contact name'), T('contact_email', 'Contact email'), T('partners', 'Partners (JSON array)', 'json'), T('regions', 'Regions (JSON array)', 'json'), T('funding_sources', 'Funding sources (JSON array)', 'json')] },
    announcements: { title: 'Announcements', one: 'announcement', key: 'title', att: true, fields: [T('title', 'Title'), T('body', 'Text', 'area'), T('link', 'Link')] },
  };

  function fieldHtml(f, v) {
    const lab = `<label>${esc(f.label)}</label>`;
    if (f.kind === 'area') return lab + `<textarea name="${f.name}" rows="3">${esc(v)}</textarea>`;
    if (f.kind === 'json') return lab + `<textarea name="${f.name}" rows="5" spellcheck="false">${esc(v || '[]')}</textarea><small style="display:block;color:#60756f;margin:-4px 0 8px">Enter valid JSON. For example: [\"Step one\", \"Step two\"]</small>`;
    if (f.kind === 'select') return lab + `<select name="${f.name}">${f.options.map(([value, label]) => `<option value="${esc(value)}" ${String(v) === value ? 'selected' : ''}>${esc(label)}</option>`).join('')}</select>`;
    if (f.kind === 'date') return lab + `<input type="date" name="${f.name}" value="${esc(String(v).slice(0, 10))}">`;
    return lab + `<input name="${f.name}" value="${esc(v)}">`;
  }


  // Automatic gallery: collect photographs from published events/programs; admin pins/hides/limits them.
  // Pinning or hiding only changes the gallery row — the original event/program is never touched.
  function autoGallery(panel) {
    const box = document.createElement('div'); box.className = 'panel-card'; box.setAttribute('data-auto-box', '1');
    panel.insertBefore(box, panel.children[1] || null);
    const BADGE = { auto: ['Auto', '#0b6b5a'], pinned: ['Pinned', '#1a5fb4'], hidden: ['Hidden', '#b3261e'], available: ['Not shown', '#6b7f79'] };
    async function draw() {
      let d; try { d = await api('GET', '/dashboard/gallery-auto'); } catch (e) { box.innerHTML = '<p class="empty">' + esc(e.message) + '</p>'; return; }
      const c = d.config;
      box.innerHTML = '<h3 style="margin-top:0">Automatic photos from events &amp; programs</h3>' +
        '<div style="display:flex;gap:16px;flex-wrap:wrap;align-items:center;margin-bottom:10px">' +
        '<label style="display:flex;gap:6px;align-items:center"><input type="checkbox" data-a ' + (c.auto ? 'checked' : '') + '> Add photographs automatically</label>' +
        '<label style="display:flex;gap:6px;align-items:center"><input type="checkbox" data-s="events" ' + (c.sources.includes('events') ? 'checked' : '') + '> Events</label>' +
        '<label style="display:flex;gap:6px;align-items:center"><input type="checkbox" data-s="programs" ' + (c.sources.includes('programs') ? 'checked' : '') + '> Programs</label>' +
        '<label>Photos on homepage <input type="number" min="1" max="60" data-m value="' + esc(c.max) + '" style="width:70px"></label>' +
        '<button class="dbtn dbtn-green dbtn-sm" data-save>Save</button></div>' +
        '<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:10px">' + (d.candidates.map((x, i) => {
          const b = BADGE[x.state] || BADGE.available;
          return '<div data-i="' + i + '" style="border:1px solid #d6e3df;border-radius:10px;overflow:hidden;background:#fff"><img src="' + esc(mediaUrl(x.image)) + '" loading="lazy" style="width:100%;height:90px;object-fit:cover' + (x.state === 'hidden' ? ';opacity:.4' : '') + '">' +
            '<div style="padding:6px;font-size:12px"><div style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis" title="' + esc(x.title) + '">' + esc(x.title) + '</div><span style="color:' + b[1] + ';font-weight:700">' + b[0] + '</span> <small>(' + esc(x.source_type) + ')</small>' +
            '<div style="display:flex;gap:4px;margin-top:4px;flex-wrap:wrap">' + (x.state !== 'pinned' ? '<button class="dbtn dbtn-ghost dbtn-sm" data-act="pin">Pin</button>' : '') + (x.state !== 'hidden' ? '<button class="dbtn dbtn-ghost dbtn-sm" data-act="hide">Hide</button>' : '') + (x.state === 'pinned' || x.state === 'hidden' ? '<button class="dbtn dbtn-ghost dbtn-sm" data-act="restore">Reset</button>' : '') + '</div></div></div>';
        }).join('') || '<p class="empty">No published event or program photographs yet.</p>') + '</div>';
      box.onclick = async (e) => {
        const save = e.target.closest('[data-save]'); const act = e.target.closest('[data-act]');
        try {
          if (save) { await api('PUT', '/dashboard/gallery-auto', { auto: $('[data-a]', box).checked, sources: [...box.querySelectorAll('[data-s]')].filter((x) => x.checked).map((x) => x.dataset.s), max: Number($('[data-m]', box).value) || 6 }); toast('Gallery settings saved.'); draw(); }
          else if (act) { const x = d.candidates[Number(act.closest('[data-i]').dataset.i)]; const r = await api('POST', '/dashboard/gallery-auto/' + act.dataset.act, x); toast(act.dataset.act === 'restore' && r.removed === 0 ? 'This is a manual gallery item — remove it from the list below.' : 'Gallery updated.'); draw(); }
        } catch (er) { toast(er.message, true); }
      };
    }
    draw();
  }

  async function renderType(type) {
    const cfg = TYPES[type]; const panel = $(`[data-view-panel="${type}"]`); if (!panel) return;
    panel.innerHTML = `<h1>${esc(cfg.title)}</h1><div class="panel-card" style="display:flex;gap:8px;flex-wrap:wrap"><button class="dbtn dbtn-green" data-new><i class="fas fa-plus"></i> Add ${esc(cfg.one)}</button>${cfg.slider ? '<button class="dbtn dbtn-ghost" data-preview><i class="fas fa-eye"></i> Preview slider</button>' : ''}</div><div class="panel-card"><div data-list></div></div>`;
    if (type === 'galleries') autoGallery(panel);
    let items = [];
    async function load() {
      try { items = (await api('GET', '/content/' + type)).items; } catch (e) { $('[data-list]', panel).innerHTML = `<p class="empty">${esc(e.message)}</p>`; return; }
      $('[data-list]', panel).innerHTML = items.length ? `<table class="dash-tbl"><thead><tr><th></th><th>${esc(cfg.one)}</th><th>Status</th><th>Order</th><th></th></tr></thead><tbody>${items.map((it, i) => `<tr data-id="${esc(it.id)}">
        <td>${it[cfg.img] ? `<img src="${esc(mediaUrl(it[cfg.img]))}" style="height:38px;width:60px;object-fit:cover;border-radius:5px">` : ''}</td><td>${esc(it[cfg.key] || '(untitled)')}${it.featured ? ' ⭐' : ''}</td>
        <td>${esc(it.approval_status || '')}${it.published ? '' : ' · hidden'}</td>
        <td><button class="dbtn dbtn-ghost dbtn-sm" data-up ${i ? '' : 'disabled'}>↑</button><button class="dbtn dbtn-ghost dbtn-sm" data-down ${i < items.length - 1 ? '' : 'disabled'}>↓</button></td>
        <td class="row-actions"><button class="dbtn dbtn-ghost dbtn-sm" data-vis>${it.published ? 'Hide' : 'Show'}</button>${it.approval_status && it.approval_status !== 'approved' ? '<button class="dbtn dbtn-green dbtn-sm" data-ok>Approve</button><button class="dbtn dbtn-ghost dbtn-sm" data-no>Reject</button>' : ''}
        <button class="dbtn dbtn-ghost dbtn-sm" data-edit><i class="fas fa-pen"></i></button><button class="dbtn dbtn-red dbtn-sm" data-del><i class="fas fa-trash"></i></button></td></tr>`).join('')}</tbody></table>` : '<p class="empty">Nothing here yet.</p>';
    }
    function form(item) {
      const o = overlay(`<h3 style="margin-top:0">${item ? 'Edit' : 'New'} ${esc(cfg.one)}</h3><form class="dash-form" data-f>${cfg.fields.map((f) => fieldHtml(f, item ? item[f.name] ?? '' : '')).join('')}
        <div style="display:flex;gap:16px;margin:10px 0;flex-wrap:wrap"><label style="display:flex;gap:6px;align-items:center"><input type="checkbox" name="published" ${(item ? item.published : true) ? 'checked' : ''}> Visible on website</label>
        ${cfg.feat ? `<label style="display:flex;gap:6px;align-items:center"><input type="checkbox" name="featured" ${item && item.featured ? 'checked' : ''}> Featured on homepage</label>` : ''}
        <label>Order <input type="number" name="display_order" value="${esc(item ? item.display_order : items.length + 1)}" style="width:80px"></label></div>
        <div data-att></div><div style="display:flex;gap:8px;margin-top:12px"><button class="dbtn dbtn-green" type="submit">Save</button><button class="dbtn dbtn-ghost" type="button" data-x>Cancel</button></div></form>`, true);
      enhanceMediaInputs(o);
      if (cfg.att) { if (item) attachmentsEditor($('[data-att]', o), type, item.id); else $('[data-att]', o).innerHTML = '<p style="font-size:12px;color:#5a726c">Save first, then reopen to attach documents.</p>'; }
      $('[data-x]', o).onclick = () => o.close();
      $('[data-f]', o).addEventListener('submit', async (e) => {
        e.preventDefault(); const fd = new FormData(e.target); const body = {};
        try {
          cfg.fields.forEach((f) => { const value = fd.get(f.name); if (f.kind === 'json') { try { body[f.name] = value.trim() ? JSON.stringify(JSON.parse(value)) : '[]'; } catch (_) { throw new Error('Invalid JSON in ' + f.label + '. Please correct it before saving.'); } } else body[f.name] = value; });
          if (cfg.feat) body.featured = fd.get('featured') ? 1 : 0;
          const saved = item ? (await api('PUT', `/content/${type}/${encodeURIComponent(item.id)}`, body)).item : (await api('POST', `/content/${type}`, body)).item;
          await api('PATCH', `/content/${type}/${encodeURIComponent(saved.id)}/status`, { published: !!fd.get('published'), displayOrder: Number(fd.get('display_order')) || 0 });
          toast('Saved.'); o.close(); load();
        } catch (er) { toast(er.message, true); }
      });
    }
    bind(panel, async (e) => {
      if (e.target.closest('[data-new]')) return form(null);
      if (e.target.closest('[data-preview]')) return preview(items.filter((i) => i.published));
      const tr = e.target.closest('tr[data-id]'); if (!tr) return; const idx = [...tr.parentNode.children].indexOf(tr); const it = items[idx]; const id = encodeURIComponent(it.id);
      try {
        if (e.target.closest('[data-edit]')) form(it);
        else if (e.target.closest('[data-del]')) { if (confirm('Delete this ' + cfg.one + '?')) { await api('DELETE', `/content/${type}/${id}`); load(); } }
        else if (e.target.closest('[data-vis]')) { await api('PATCH', `/content/${type}/${id}/status`, { published: !it.published }); load(); }
        else if (e.target.closest('[data-ok]')) { await api('PATCH', `/content/${type}/${id}/status`, { approvalStatus: 'approved', published: true }); load(); }
        else if (e.target.closest('[data-no]')) { await api('PATCH', `/content/${type}/${id}/status`, { approvalStatus: 'rejected' }); load(); }
        else if (e.target.closest('[data-up],[data-down]')) {
          const j = e.target.closest('[data-up]') ? idx - 1 : idx + 1; const order = items.map((x) => x.id); [order[idx], order[j]] = [order[j], order[idx]];
          for (let n = 0; n < order.length; n++) await api('PATCH', `/content/${type}/${encodeURIComponent(order[n])}/status`, { displayOrder: n + 1 });
          load();
        }
      } catch (er) { toast(er.message, true); }
    });
    load();
  }

  function preview(slides) {
    if (!slides.length) return toast('No visible slides to preview.', true);
    let i = 0; const o = overlay('<div data-s></div><div style="display:flex;justify-content:space-between;margin-top:8px"><button class="dbtn dbtn-ghost" data-p>‹ Prev</button><span data-c></span><button class="dbtn dbtn-ghost" data-n>Next ›</button></div>', true);
    const draw = () => {
      const s = slides[i];
      $('[data-s]', o).innerHTML = `<div style="position:relative;height:340px;border-radius:12px;overflow:hidden;background:#10312b url('${esc(mediaUrl(s.image))}') center/cover;color:#fff"><div style="position:absolute;inset:0;background:linear-gradient(90deg,rgba(0,0,0,.65),transparent);padding:40px;display:flex;flex-direction:column;justify-content:center;gap:8px"><h2 style="margin:0">${esc(s.heading)}</h2><p style="margin:0;max-width:480px">${esc(s.subheading || s.description || '')}</p><div style="display:flex;gap:8px;margin-top:8px">${s.primary_label ? `<span class="dbtn dbtn-green">${esc(s.primary_label)}</span>` : ''}${s.secondary_label ? `<span class="dbtn dbtn-ghost" style="color:#fff">${esc(s.secondary_label)}</span>` : ''}</div></div></div>`;
      $('[data-c]', o).textContent = `${i + 1} / ${slides.length}`;
    };
    $('[data-p]', o).onclick = () => { i = (i - 1 + slides.length) % slides.length; draw(); }; $('[data-n]', o).onclick = () => { i = (i + 1) % slides.length; draw(); }; draw();
  }

  function renderMedia() {
    const p = $('[data-view-panel="media"]');
    p.innerHTML = '<h1>Media Library</h1><p class="sub">Images, banners, logos, videos, PDF and Word documents. Click a file to edit, replace or delete it.</p><div class="panel-card" data-host></div>';
    mediaBrowser($('[data-host]', p), { canEdit: true, onSelect: (m, reload) => m && mediaDetail(m, reload) });
  }

  async function renderCountries() {
    const p = $('[data-view-panel="countries"]');
    p.innerHTML = '<h1>Country Offices &amp; Representatives</h1><div class="panel-card"><button class="dbtn dbtn-green" data-new><i class="fas fa-plus"></i> Add country office</button></div><div class="panel-card"><div data-list>Loading…</div></div>';
    let list = []; let reps = [];
    async function load() {
      try {
        list = (await api('GET', '/countries')).countries;
        const u = await api('GET', '/users?role=country_rep'); reps = (u.users || u.items || []).filter((x) => ((x.role && x.role.name) || x.role) === 'country_rep');
      } catch (e) { $('[data-list]', p).innerHTML = esc(e.message); return; }
      $('[data-list]', p).innerHTML = `<table class="dash-tbl"><thead><tr><th></th><th>Country</th><th>Representative</th><th>Account</th><th>Status</th><th></th></tr></thead><tbody>${list.map((c) => { const u = reps.find((r) => r.id === c.rep_user_id); return `<tr data-id="${esc(c.id)}">
        <td>${c.rep_photo ? `<img src="${esc(mediaUrl(c.rep_photo))}" style="height:40px;width:40px;object-fit:cover;border-radius:50%">` : ''}</td><td>${esc(c.flag || '')} ${esc(c.name)} <small>${esc(c.city || '')}</small></td><td>${esc(c.rep_name || '—')}</td>
        <td>${u ? esc(u.username) : '<i>unassigned</i>'}</td><td>${c.published ? 'Visible' : 'Hidden'} · ${esc(c.status)}</td>
        <td class="row-actions"><button class="dbtn dbtn-ghost dbtn-sm" data-edit><i class="fas fa-pen"></i></button><button class="dbtn dbtn-red dbtn-sm" data-del><i class="fas fa-trash"></i></button></td></tr>`; }).join('')}</tbody></table>`;
    }
    function form(c) {
      const F = (n, l, k) => fieldHtml(T(n, l, k), c ? c[n] ?? '' : '');
      const o = overlay(`<h3 style="margin-top:0">${c ? 'Edit' : 'New'} country office</h3><form class="dash-form" data-f>
        <h4>Office</h4>${F('name', 'Country name')}${F('flag', 'Flag (emoji)')}${F('iso', 'ISO code')}${F('city', 'City')}${F('blurb', 'Short description')}${F('intro', 'Introduction', 'area')}${F('phone', 'Office phone')}${F('email', 'Office email')}${F('hero', 'Banner image')}
        <h4>Representative profile</h4>${F('rep_name', 'Full name')}${F('rep_title', 'Title')}${F('rep_bio', 'Biography', 'area')}${F('rep_photo', 'Photograph')}${F('rep_email', 'Public email')}${F('rep_phone', 'Public phone')}
        <label style="display:flex;gap:6px"><input type="checkbox" name="public_contact" ${c && c.public_contact ? 'checked' : ''}> Show representative email/phone publicly</label>
        <h4>Account &amp; visibility</h4><label>Assigned representative account</label><select name="rep_user_id"><option value="">— none —</option>${reps.map((r) => `<option value="${r.id}" ${c && c.rep_user_id === r.id ? 'selected' : ''}>${esc(r.full_name || r.username)} (${esc(r.username)})${r.status && r.status !== 'active' ? ' – ' + esc(r.status) : ''}</option>`).join('')}</select>
        <label>Display order</label><input type="number" name="display_order" value="${esc(c ? c.display_order : list.length + 1)}">
        <label>Status</label><select name="status"><option ${c && c.status === 'suspended' ? '' : 'selected'}>active</option><option ${c && c.status === 'suspended' ? 'selected' : ''}>suspended</option></select>
        <label style="display:flex;gap:6px"><input type="checkbox" name="published" ${!c || c.published ? 'checked' : ''}> Visible on public website</label>
        <div style="display:flex;gap:8px;margin-top:12px"><button class="dbtn dbtn-green" type="submit">Save</button><button class="dbtn dbtn-ghost" type="button" data-x>Cancel</button></div></form>`, true);
      enhanceMediaInputs(o); $('[data-x]', o).onclick = () => o.close();
      $('[data-f]', o).addEventListener('submit', async (e) => {
        e.preventDefault(); const fd = new FormData(e.target); const b = Object.fromEntries(fd);
        b.public_contact = fd.get('public_contact') ? 1 : 0; b.published = fd.get('published') ? 1 : 0; b.display_order = Number(b.display_order) || 0; b.rep_user_id = b.rep_user_id ? Number(b.rep_user_id) : null;
        try {
          if (c) await api('PUT', '/countries/' + c.id, b);
          else { const rep = b.rep_user_id; delete b.rep_user_id; const n = await api('POST', '/countries', b); if (rep) await api('PUT', `/countries/${n.country.id}/representative`, { userId: rep }); }
          toast('Saved.'); o.close(); load();
        } catch (er) { toast(er.message, true); }
      });
    }
    bind(p, async (e) => {
      if (e.target.closest('[data-new]')) return form(null);
      const tr = e.target.closest('tr[data-id]'); if (!tr) return; const c = list.find((x) => x.id === tr.dataset.id);
      if (e.target.closest('[data-edit]')) form(c);
      else if (e.target.closest('[data-del]')) {
        try { if (confirm('Delete country office "' + c.name + '"?')) { await api('DELETE', '/countries/' + c.id); load(); } }
        catch (er) { if (er.status === 409) { if (confirm(er.message)) { await api('DELETE', `/countries/${c.id}?force=1`); load(); } } else toast(er.message, true); }
      }
    });
    load();
  }

  async function renderHomepage() {
    const p = $('[data-view-panel="homepage"]');
    p.innerHTML = '<h1>Homepage Sections</h1><p class="sub">Show/hide sections and change their order.</p><div class="panel-card" data-l>Loading…</div>';
    async function load() {
      const { sections } = await api('GET', '/dashboard/homepage-sections'); const l = $('[data-l]', p);
      l.innerHTML = `<table class="dash-tbl"><tbody>${sections.map((s, i) => `<tr data-k="${esc(s.section_key)}"><td><input data-t value="${esc(s.title || s.section_key)}"></td><td><label><input type="checkbox" data-v ${s.visible ? 'checked' : ''}> Visible</label></td>
        <td><button class="dbtn dbtn-ghost dbtn-sm" data-up ${i ? '' : 'disabled'}>↑</button><button class="dbtn dbtn-ghost dbtn-sm" data-down ${i < sections.length - 1 ? '' : 'disabled'}>↓</button></td></tr>`).join('')}</tbody></table>`;
      l.onclick = async (e) => {
        const tr = e.target.closest('tr[data-k]'); if (!tr || !e.target.closest('[data-up],[data-down]')) return; const idx = [...tr.parentNode.children].indexOf(tr);
        const j = e.target.closest('[data-up]') ? idx - 1 : idx + 1; const ks = sections.map((s) => s.section_key); [ks[idx], ks[j]] = [ks[j], ks[idx]];
        for (let n = 0; n < ks.length; n++) await api('PUT', '/dashboard/homepage-sections/' + ks[n], { displayOrder: n + 1 }); load();
      };
      l.onchange = async (e) => { const tr = e.target.closest('tr[data-k]'); if (!tr) return; await api('PUT', '/dashboard/homepage-sections/' + tr.dataset.k, e.target.matches('[data-v]') ? { visible: e.target.checked } : { title: e.target.value }); toast('Saved.'); };
    }
    load().catch((e) => { $('[data-l]', p).textContent = e.message; });
  }


  let ME = null;
  async function renderOverview() {
    const p = $('[data-view-panel="overview"]');
    p.innerHTML = '<h1>Overview</h1><p class="sub">Website activity and pending work at a glance.</p><div class="stat-row" data-stats></div>';
    try {
      const { stats } = await api('GET', '/dashboard/stats');
      const L = { users: 'Users', countries: 'Countries', pending: 'Pending approval', companies: 'Companies', events: 'Events', news: 'News' };
      $('[data-stats]', p).innerHTML = Object.keys(L).filter((k) => stats[k] !== undefined).map((k) => '<div class="stat-card"><b>' + esc(stats[k]) + '</b><span>' + L[k] + '</span></div>').join('');
    } catch (e) { $('[data-stats]', p).innerHTML = '<p class="empty">' + esc(e.message) + '</p>'; }
  }

  async function renderUsers() {
    const p = $('[data-view-panel="users"]');
    p.innerHTML = '<h1>Users</h1><p class="sub">Members, country representatives and administrators. A representative\u2019s country assignment is kept in sync with the country office record.</p><div class="panel-card"><button class="dbtn dbtn-green" data-new><i class="fas fa-user-plus"></i> Create account</button></div><div class="panel-card"><div data-list>Loading\u2026</div></div>';
    let users = []; let countries = [];
    async function load() {
      try { users = (await api('GET', '/users')).users; countries = (await api('GET', '/countries')).countries; } catch (e) { $('[data-list]', p).textContent = e.message; return; }
      const cname = (id) => { const c = countries.find((x) => x.id === id); return c ? c.name : ''; };
      $('[data-list]', p).innerHTML = users.length ? '<table class="dash-tbl"><thead><tr><th>User</th><th>Role</th><th>Country</th><th>Status</th><th></th></tr></thead><tbody>' + users.map((u) => '<tr data-id="' + u.id + '"><td><b>' + esc(u.full_name || u.username) + '</b><br><small>' + esc(u.username) + ' \u00b7 ' + esc(u.email || '') + '</small></td><td>' + esc(u.role) + '</td><td>' + esc(cname(u.country_id) || (u.role === 'country_rep' ? '\u2014 unassigned' : '')) + '</td><td>' + esc(u.status) + '</td>' +
        '<td class="row-actions"><button class="dbtn dbtn-ghost dbtn-sm" data-edit>Edit</button><button class="dbtn dbtn-ghost dbtn-sm" data-susp>' + (u.status === 'suspended' ? 'Activate' : 'Suspend') + '</button><button class="dbtn dbtn-red dbtn-sm" data-del>Remove</button></td></tr>').join('') + '</tbody></table>' : '<p class="empty">No users.</p>';
    }
    const countryOpts = (sel) => '<option value="">\u2014 none \u2014</option>' + countries.map((c) => '<option value="' + esc(c.id) + '"' + (c.id === sel ? ' selected' : '') + '>' + esc(c.flag || '') + ' ' + esc(c.name) + (c.rep_user_id && c.id !== sel ? ' (has a representative)' : '') + '</option>').join('');
    function form(u) {
      const isSuper = ME && ME.role === 'super_admin';
      const roles = ['member', 'country_rep'].concat(isSuper ? ['admin'] : []);
      const o = overlay('<h3 style="margin-top:0">' + (u ? 'Edit account' : 'Create account') + '</h3><form class="dash-form" data-f><label>Username</label><input name="username" required value="' + esc(u ? u.username : '') + '"><label>Full name</label><input name="fullName" value="' + esc(u ? u.full_name || '' : '') + '"><label>Email</label><input name="email" type="email" required value="' + esc(u ? u.email || '' : '') + '">' +
        (u && !isSuper ? '' : '<label>Role</label><select name="role">' + roles.map((r) => '<option' + (u && u.role === r ? ' selected' : '') + '>' + r + '</option>').join('') + '</select>') +
        '<div data-cwrap><label>Country (representatives)</label><select name="countryId">' + countryOpts(u && u.country_id) + '</select><small style="color:#5a726c">Assigning a country moves the representative role to this account and updates the country office record.</small></div>' +
        (u ? '' : '<label>Temporary password (min 8)</label><input name="tempPassword" type="text" required minlength="8"><small style="color:#5a726c">The user must change it at first login.</small>') +
        '<div style="display:flex;gap:8px;margin-top:12px"><button class="dbtn dbtn-green" type="submit">Save</button><button class="dbtn dbtn-ghost" type="button" data-x>Cancel</button></div></form>');
      const sync = () => { const r = $('[name="role"]', o); const role = r ? r.value : (u && u.role); $('[data-cwrap]', o).style.display = role === 'country_rep' ? '' : 'none'; };
      const rs = $('[name="role"]', o); if (rs) rs.addEventListener('change', sync); sync();
      $('[data-x]', o).onclick = () => o.close();
      $('[data-f]', o).addEventListener('submit', async (e) => {
        e.preventDefault(); const b = Object.fromEntries(new FormData(e.target)); const rep = (b.role || (u && u.role)) === 'country_rep';
        try {
          if (!u) { await api('POST', '/users', { ...b, countryId: rep ? b.countryId || null : null }); }
          else {
            await api('PUT', '/users/' + u.id, { username: b.username, email: b.email, fullName: b.fullName, countryId: rep ? b.countryId || null : undefined });
            if (b.role && b.role !== u.role) await api('PATCH', '/users/' + u.id + '/role', { role: b.role, countryId: b.role === 'country_rep' ? b.countryId || null : null });
          }
          toast('Saved.'); o.close(); load();
        } catch (er) { toast(er.message, true); }
      });
    }
    bind(p, async (e) => {
      if (e.target.closest('[data-new]')) return form(null);
      const tr = e.target.closest('tr[data-id]'); if (!tr) return; const u = users.find((x) => String(x.id) === tr.dataset.id);
      try {
        if (e.target.closest('[data-edit]')) form(u);
        else if (e.target.closest('[data-susp]')) { await api('PATCH', '/users/' + u.id + '/status', { status: u.status === 'suspended' ? 'active' : 'suspended' }); load(); }
        else if (e.target.closest('[data-del]') && confirm('Remove ' + u.username + '? Their content is kept; they are detached from any country office.')) { await api('DELETE', '/users/' + u.id); load(); }
      } catch (er) { toast(er.message, true); }
    });
    load();
  }

  async function renderApprovals() {
    const p = $('[data-view-panel="approvals"]');
    p.innerHTML = '<h1>Pending Approvals</h1><p class="sub">Content submitted by representatives and members awaiting review.</p><div class="panel-card" data-l>Loading\u2026</div>';
    const TYPES_A = ['companies', 'investors', 'programs', 'events', 'articles', 'announcements', 'galleries', 'opportunities'];
    async function load() {
      const all = [];
      for (const t of TYPES_A) { try { (await api('GET', '/content/' + t + '?status=pending')).items.forEach((i) => all.push({ t, i })); } catch (_) { /* type not available */ } }
      $('[data-l]', p).innerHTML = all.length ? all.map(({ t, i }) => '<div class="approval-card" data-t="' + t + '" data-id="' + esc(i.id) + '" style="display:flex;gap:10px;align-items:center;justify-content:space-between;border:1px solid #d6e3df;border-radius:10px;padding:10px;margin-bottom:8px"><div><b>' + esc(i.title || i.name || i.id) + '</b> <small>(' + t + (i.country_id ? ' \u00b7 ' + esc(i.country_id) : '') + ')</small></div><div><button class="dbtn dbtn-green dbtn-sm" data-ok>Approve &amp; publish</button> <button class="dbtn dbtn-red dbtn-sm" data-no>Reject</button></div></div>').join('') : '<p class="empty">Nothing is waiting for approval.</p>';
    }
    p.onclick = async (e) => {
      const c = e.target.closest('.approval-card'); if (!c) return; const url = '/content/' + c.dataset.t + '/' + encodeURIComponent(c.dataset.id) + '/status';
      try { if (e.target.closest('[data-ok]')) await api('PATCH', url, { approvalStatus: 'approved', published: true }); else if (e.target.closest('[data-no]')) await api('PATCH', url, { approvalStatus: 'rejected' }); else return; toast('Updated.'); load(); } catch (er) { toast(er.message, true); }
    };
    load();
  }

  function ensurePanel(name) { let p = $(`[data-view-panel="${name}"]`); if (!p) { p = document.createElement('section'); p.className = 'view'; p.dataset.viewPanel = name; $('.dash-main').appendChild(p); } return p; }
  function repInit() {
    const mb = $('[data-modal-body]'); const host = $('[data-country-form]');
    const ATT = ['companies', 'programs', 'events', 'articles', 'announcements'];
    const run = () => {
      if (mb) {
        enhanceMediaInputs(mb);
        const f = $('[data-content-form][data-id]', mb);
        if (f && ATT.includes(f.dataset.type) && !$('[data-att]', mb)) { const d = document.createElement('div'); d.dataset.att = '1'; f.insertBefore(d, f.lastElementChild); attachmentsEditor(d, f.dataset.type, f.dataset.id); }
      }
      if (host) enhanceMediaInputs(host);
    };
    [mb, host].filter(Boolean).forEach((n) => new MutationObserver(run).observe(n, { childList: true, subtree: true }));
  }
  function init() {
    if (!/admin/.test(location.pathname)) return repInit();
    const nav = $('.dash-side'); if (!nav || !$('.dash-main') || !$('[data-view-panel="overview"]') || document.body.dataset.cmsInit) return;
    document.body.dataset.cmsInit = '1';
    api('GET', '/auth/me').then((r) => { ME = r.user; }).catch(() => {});
    renderOverview();
    ['media', ...Object.keys(TYPES)].forEach(ensurePanel);
    const add = (name, icon, label, before) => { if ($(`[data-view="${name}"]`, nav)) return; const b = document.createElement('button'); b.dataset.view = name; b.innerHTML = `<i class="fas ${icon}"></i> ${label}`; nav.insertBefore(b, (before && $(`[data-view="${before}"]`, nav)) || null); };
    add('media', 'fa-photo-film', 'Media Library', 'users'); add('hero_slides', 'fa-sliders', 'Homepage Slider', 'approvals'); add('homepage', 'fa-table-columns', 'Homepage Sections', 'approvals'); add('partners', 'fa-handshake-angle', 'Partners', 'galleries');
    const RENDER = { media: renderMedia, countries: renderCountries, homepage: renderHomepage, overview: renderOverview, users: renderUsers, approvals: renderApprovals };
    // Replace buttons (drops admin.js' stale handlers) and route clicks here; legacy views still delegate to admin.js functions.
    nav.querySelectorAll('[data-view]').forEach((b) => b.replaceWith(b.cloneNode(true)));
    nav.addEventListener('click', (e) => {
      const b = e.target.closest('[data-view]'); if (!b) return; const name = b.dataset.view;
      nav.querySelectorAll('[data-view]').forEach((x) => x.classList.toggle('active', x === b));
      document.querySelectorAll('.view').forEach((v) => v.classList.toggle('active', v.dataset.viewPanel === name));
      if (RENDER[name]) RENDER[name](); else if (TYPES[name]) renderType(name);
      else if (name === 'overview' && typeof renderOverview === 'function') renderOverview();
      else if (name === 'users' && typeof loadUsers === 'function') loadUsers();
      else if (name === 'approvals' && typeof loadApprovals === 'function') loadApprovals();
      else if (typeof loadContentList === 'function') loadContentList(name);
    });
    const mb = $('[data-modal-body]'); if (mb) new MutationObserver(() => enhanceMediaInputs(mb)).observe(mb, { childList: true, subtree: true });
  }
  window.WGIH_CMS = { pickMedia, enhanceMediaInputs, attachmentsEditor, api, upload, esc, mediaUrl, overlay };
  document.addEventListener('DOMContentLoaded', () => setTimeout(init, 400));
})();
