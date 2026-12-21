/**
 * Public homepage CMS renderer.
 * Fetches ONE payload (/api/public/homepage) and rebuilds the homepage sections from it:
 * slider, news, featured companies, training banners, events, gallery, partners, plus
 * section visibility and order. The static markup in index.html is the fallback: any section
 * whose API data is empty is left exactly as authored, and if the request fails nothing changes.
 */
(function () {
  'use strict';
  if (!document.querySelector('.hero-slider')) return;
  window.WGIH_HOME_CMS = true; // tells site-dynamic.js not to also rewrite the news list

  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]; }); };
  // Only http(s), mailto, anchors and site-relative paths — never javascript:/data: from the database.
  var safeUrl = function (u) {
    u = String(u == null ? '' : u).trim();
    if (!u) return '';
    if (/^(https?:|mailto:|tel:|#|\/(?!\/))/i.test(u)) return u;
    if (/^[a-z][a-z0-9+.-]*:/i.test(u) || u.indexOf('//') === 0) return '';
    return u; // relative path such as images/x.jpg or page.html
  };
  var isExternal = function (u) { return /^https?:/i.test(u); };

  function heading(h) { // "{{x}}" => highlighted span, newline => <br>
    return esc(h).replace(/\{\{(.+?)\}\}/g, '<span class="highlight">$1</span>').replace(/\n/g, '<br>');
  }
  function btn(label, href, primary, icon) {
    var u = safeUrl(href); if (!label || !u) return '';
    return '<a href="' + esc(u) + '" class="cta-button ' + (primary ? 'primary' : 'secondary') + '"' + (isExternal(u) || /\.pdf($|\?)/i.test(u) ? ' target="_blank" rel="noopener"' : '') + '><i class="fas ' + icon + '"></i> ' + esc(label) + '</a>';
  }

  /* ---------------- slider ---------------- */
  function renderSlider(slides) {
    var slider = $('.hero-slider'); if (!slider || slider.getAttribute('data-preserve-curated') === 'true' || !slides.length) return;
    slider.innerHTML = slides.map(function (s, i) {
      var poster = /poster/i.test(s.image || '');
      var img = safeUrl(s.image); if (!img) return '';
      var buttons = btn(s.primary_label, s.primary_href, true, i === 0 && poster ? 'fa-info-circle' : 'fa-arrow-right') + btn(s.secondary_label, s.secondary_href, true, 'fa-file-lines');
      return '<div class="slide' + (poster ? ' slide-poster' : '') + (i === 0 ? ' active' : '') + '">' +
        '<img src="' + esc(img) + '" alt="' + esc(String(s.heading || '').replace(/\{\{|\}\}/g, '')) + '"' + (i ? ' loading="lazy"' : '') + '>' +
        '<div class="slide-overlay' + (poster ? ' slide-overlay-poster' : '') + '"></div>' +
        '<div class="slide-content">' + (s.heading ? '<h1>' + heading(s.heading) + '</h1>' : '') +
        (s.subheading ? '<p>' + esc(s.subheading) + '</p>' : '') + (s.description ? '<p class="slide-desc">' + esc(s.description) + '</p>' : '') +
        (buttons ? '<div style="display:flex;gap:10px;flex-wrap:wrap;">' + buttons + '</div>' : '') + '</div></div>';
    }).join('');
    var els = $$('.slide', slider); if (!els.length) return;
    var host = slider.parentNode;
    var ind = $('.slide-indicators', host);
    if (ind) ind.innerHTML = els.map(function (_, i) { return '<span class="indicator' + (i ? '' : ' active') + '"></span>'; }).join('');
    // script.js bound its handlers to the static slides — swap the arrows for clean clones and rebind.
    var prev = $('.nav-prev', host), next = $('.nav-next', host);
    [prev, next].forEach(function (b) { if (b) b.parentNode.replaceChild(b.cloneNode(true), b); });
    prev = $('.nav-prev', host); next = $('.nav-next', host);
    var cur = 0, inds = $$('.indicator', host);
    function show(n) { cur = (n + els.length) % els.length; els.forEach(function (e, i) { e.classList.toggle('active', i === cur); }); inds.forEach(function (e, i) { e.classList.toggle('active', i === cur); }); }
    if (prev) prev.addEventListener('click', function () { show(cur - 1); });
    if (next) next.addEventListener('click', function () { show(cur + 1); });
    inds.forEach(function (e, i) { e.addEventListener('click', function () { show(i); }); });
    var multi = els.length > 1;
    if (prev) prev.style.display = multi ? '' : 'none'; if (next) next.style.display = multi ? '' : 'none'; if (ind) ind.style.display = multi ? '' : 'none';
  }

  /* ---------------- country representatives ---------------- */
  function renderReps(items) {
    var wrap = $('.reps-section'); if (!wrap) return;
    if (!items || !items.length) return; // keep the six-card static fallback
    // Never replace the complete static presentation with a partial CMS response.
    // The homepage's required public representatives are these six country IDs.
    var required = ['ethiopia', 'ghana', 'kenya', 'rwanda', 'nigeria', 'south-africa'];
    var byId = {};
    items.forEach(function (r) { if (r && r.id) byId[String(r.id)] = r; });
    if (!required.every(function (id) { return byId[id] && safeUrl(byId[id].rep_photo); })) return;
    items = required.map(function (id) { return byId[id]; });
    var list = $('.reps-grid', wrap);
    if (!list) return;
    list.innerHTML = items.map(function (r) {
      var photo = safeUrl(r.rep_photo) || '';
      var href = 'country.html?id=' + encodeURIComponent(r.id);
      return '<a class="rep-card" href="' + esc(href) + '" style="text-decoration:none;color:inherit">' +
        (photo ? '<img src="' + esc(photo) + '" alt="' + esc(r.rep_name || r.name) + '" loading="lazy" class="rep-photo">' : '<div class="rep-photo rep-photo-placeholder"><i class="fas fa-user" aria-hidden="true"></i></div>') +
        '<div class="rep-info"><div class="rep-flag">' + esc(r.flag || '') + '</div>' +
        '<h4 class="rep-name">' + esc(r.rep_name || '—') + '</h4>' +
        '<p class="rep-title">' + esc(r.rep_title || ('Country Representative, ' + r.name)) + '</p>' +
        '<p class="rep-country">' + esc(r.name) + '</p></div></a>';
    }).join('');
  }

  /* ---------------- news / events / companies / training / gallery / partners ---------------- */
  function renderNews(items) {
    var list = $('.news-sidebar .news-list'); if (!list || list.getAttribute('data-preserve-curated') === 'true' || !items.length) return;
    list.innerHTML = items.map(function (a) {
      var href = safeUrl(a.link) || 'article.html?id=' + encodeURIComponent(a.id);
      var img = safeUrl(a.image) || 'images/news-1.jpg';
      return '<a class="news-item" href="' + esc(href) + '" style="text-decoration:none;color:inherit;"><img src="' + esc(img) + '" alt="' + esc(a.title) + '"><div class="news-content"><div class="news-date">' + esc(a.date || '') + '</div><h4>' + esc(a.headline || a.title) + '</h4></div><i class="fas fa-arrow-right"></i></a>';
    }).join('');
    var nodes = $$('.news-item', list), i = 0;
    if (window.__wgihNewsTimer) clearInterval(window.__wgihNewsTimer);
    function tick() { nodes.forEach(function (n) { n.classList.remove('is-live'); }); nodes[i].classList.add('is-live'); i = (i + 1) % nodes.length; }
    tick(); window.__wgihNewsTimer = setInterval(tick, 4000);
  }

  function renderEvents(items) {
    var grid = $('.events-grid'); if (!grid || grid.getAttribute('data-preserve-curated') === 'true' || !items.length) return;
    grid.innerHTML = items.map(function (e) {
      var href = safeUrl(e.link) || 'event.html?id=' + encodeURIComponent(e.id);
      return '<a class="event-card" href="' + esc(href) + '" style="text-decoration:none;color:inherit;display:block;">' + (safeUrl(e.image) ? '<img src="' + esc(safeUrl(e.image)) + '" alt="' + esc(e.title) + '" loading="lazy">' : '') +
        '<div class="event-info">' + (e.date ? '<span class="event-date">' + esc(e.date).replace(/\n/g, '<br>') + '</span>' : '') + '<h4>' + esc(e.title) + '</h4>' + (e.where_text ? '<p>' + esc(e.where_text) + '</p>' : '') + '</div></a>';
    }).join('');
  }

  function renderCompanies(items) {
    var track = $('.company-track'); if (!track || !items.length) return;
    var html = items.map(function (c) {
      var fig = '<figure class="company-item"><img src="' + esc(safeUrl(c.logo)) + '" alt="' + esc(c.name) + '" loading="lazy"><figcaption>' + esc(c.name) + '</figcaption></figure>';
      var u = safeUrl(c.website);
      return u && isExternal(u) ? fig.replace('<figure', '<figure data-href="' + esc(u) + '"') : fig;
    }).join('');
    track.innerHTML = html + html; // duplicated once so the CSS loop (translateX(-50%)) is seamless
  }

  function renderTraining(items) {
    var img = $('.training-card .card-content img'); if (!img || !items.length) return;
    var i = 0;
    function show() { var t = items[i]; img.src = safeUrl(t.image); img.alt = t.title || 'Training'; i = (i + 1) % items.length; }
    show(); if (items.length > 1) setInterval(show, 5000);
  }

  function renderGallery(g) {
    var grid = $('.gallery-grid'); if (!grid || grid.getAttribute('data-preserve-curated') === 'true' || !g || !g.items || !g.items.length) return;
    grid.innerHTML = g.items.slice(0, g.max || 6).map(function (it) {
      var u = safeUrl(it.image); if (!u) return '';
      if (it.kind === 'video') return '<a class="gallery-item video" href="' + esc(u) + '" target="_blank" rel="noopener"><video src="' + esc(u) + '#t=0.5" preload="metadata" muted playsinline style="width:100%;height:100%;object-fit:cover"></video><i class="fas fa-play"></i></a>';
      return '<div class="gallery-item"><img src="' + esc(u) + '" alt="' + esc(it.caption || it.title || 'Gallery') + '" loading="lazy"></div>';
    }).join('');
  }

  function renderPartners(items) {
    var grid = $('.partners-grid'); if (!grid || !items.length) return;
    grid.innerHTML = items.map(function (p) {
      var inner = '<img src="' + esc(safeUrl(p.logo)) + '" alt="' + esc(p.name) + '" loading="lazy">', u = safeUrl(p.url);
      return u && isExternal(u) ? '<a class="partner-logo" href="' + esc(u) + '" target="_blank" rel="noopener noreferrer">' + inner + '</a>' : '<div class="partner-logo">' + inner + '</div>';
    }).join('');
  }

  function renderAnnouncement(items) {
    var main = $('.main-content'); if (!main || !items.length || $('[data-cms-announce]', main)) return;
    var a = items[0], bar = document.createElement('div'); bar.setAttribute('data-cms-announce', '1');
    bar.style.cssText = 'background:#e8f6ee;border-left:4px solid #0b6e4f;padding:10px 16px;margin:0 0 10px;border-radius:8px;font-size:14px;color:#16324a;';
    bar.innerHTML = '<i class="fas fa-bullhorn" style="color:#0b6e4f;margin-right:8px;"></i>' + esc(a.title) + (safeUrl(a.link) ? ' <a href="' + esc(safeUrl(a.link)) + '" style="color:#0b6e4f;font-weight:700;">Learn more</a>' : '');
    main.insertBefore(bar, main.firstChild);
  }

  /* ---------------- section visibility + order ---------------- */
  var NODES = { hero: '.hero-section', news: '.news-sidebar', services: '.services-section', network: '.network-card', companies: '.companies-card', programs: '.training-card', reps: '.reps-section', events: '.events-section', gallery: '.gallery-section', partners: '.partners-section' };
  function applySections(sections) {
    if (!sections || !sections.length) return;
    var pos = {}, vis = {}; sections.forEach(function (s, i) { pos[s.key] = i; vis[s.key] = !!s.visible; });
    Object.keys(NODES).forEach(function (k) {
      var el = $(NODES[k]);
      // Representatives are a protected frontend fallback until the CMS payload
      // contains the complete six-country set; stale section settings cannot hide them.
      if (k === 'reps') { if (el) el.style.display = ''; return; }
      if (el && k in vis) el.style.display = vis[k] ? '' : 'none';
    });
    var order = function (keys) { var p = keys.filter(function (k) { return k in pos; }).map(function (k) { return pos[k]; }); return p.length ? Math.min.apply(null, p) : 1e6; };
    var shown = function (keys) { return keys.indexOf('reps') !== -1 || keys.some(function (k) { return !(k in vis) || vis[k]; }); };
    // featured cards reorder inside their grid; the grid shrinks to the number of visible cards
    var feat = $('.featured-sections');
    if (feat) {
      var cards = ['network', 'companies', 'programs'].filter(function (k) { return $(NODES[k]); });
      cards.sort(function (a, b) { return (pos[a] == null ? 1e6 : pos[a]) - (pos[b] == null ? 1e6 : pos[b]); }).forEach(function (k) { feat.appendChild($(NODES[k])); });
      feat.setAttribute('data-cols', String(Math.max(1, cards.filter(function (k) { return vis[k] !== false; }).length)));
    }
    var wrap = $('.hero-section-wrapper'); // hero + news share one band; order them inside it
    if (wrap) { var h = $(NODES.hero), n = $(NODES.news); if (h && n && pos.news < pos.hero) wrap.insertBefore(n, h); else if (h && n) wrap.appendChild(n); }
    var blocks = [
      { el: wrap, keys: ['hero', 'news'] }, { el: $('.services-section'), keys: ['services'] }, { el: feat, keys: ['network', 'companies', 'programs'] },
      { el: $('.reps-section'), keys: ['reps'] }, { el: $('.events-section'), keys: ['events'] }, { el: $('.gallery-section'), keys: ['gallery'] }, { el: $('.partners-section'), keys: ['partners'] }
    ].filter(function (b) { return b.el; });
    blocks.forEach(function (b) { if (!shown(b.keys)) b.el.style.display = 'none'; else if (b.el !== feat && b.keys.length > 1) b.el.style.display = ''; else if (b.el === feat) b.el.style.display = ''; });
    var main = $('.main-content');
    blocks.sort(function (a, b) { return order(a.keys) - order(b.keys); }).forEach(function (b) { main.appendChild(b.el); });
  }

  var css = document.createElement('style');
  css.textContent = '@media(min-width:1025px){.featured-sections[data-cols="2"]{grid-template-columns:repeat(2,1fr)}.featured-sections[data-cols="1"]{grid-template-columns:1fr}}.company-item[data-href]{cursor:pointer}';
  document.head.appendChild(css);
  document.addEventListener('click', function (e) { var f = e.target.closest && e.target.closest('.company-item[data-href]'); if (f) window.open(f.getAttribute('data-href'), '_blank', 'noopener'); });

  function run(d) {
    var steps = [
      function () { renderSlider(d.slides || []); }, function () { renderNews(d.news || []); }, function () { renderReps(d.reps || []); },
      function () { renderCompanies(d.companies || []); }, function () { renderTraining(d.training || []); }, function () { renderEvents(d.events || []); }, function () { renderGallery(d.gallery); },
      function () { renderPartners(d.partners || []); }, function () { renderAnnouncement(d.announcements || []); }, function () { applySections(d.sections); }
    ];
    // one failing section must never blank or break the others
    steps.forEach(function (fn) { try { fn(); } catch (e) { if (window.console) console.warn('[homepage-cms]', e); } });
  }

  function start() {
    fetch('/api/public/homepage', { credentials: 'omit' }).then(function (r) { return r.ok ? r.json() : null; })
      .then(function (d) { if (d && d.ok) run(d); }).catch(function () { /* API down: keep static content */ });
  }
  // script.js binds the static slider on DOMContentLoaded; run after it.
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { setTimeout(start, 0); }); else setTimeout(start, 0);
})();
