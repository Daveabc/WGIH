/**
 * Public-site CMS bridge. Overlays database-managed content (country offices,
 * representatives) onto the static WGIH data, and lists public document
 * attachments on detail pages. If the API is empty/unreachable the static
 * content is left untouched, so no section ever goes blank.
 */
(function () {
  'use strict';
  var W = window.WGIH; if (!W) return;
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]; }); };

  // Countries: overlay CMS fields onto the existing static directory.
  // Keep every reviewed frontend country when the public API returns only a partial list.
  try {
    var x = new XMLHttpRequest(); x.open('GET', '/api/public/countries', false); x.send();
    if (x.status === 200) {
      var items = (JSON.parse(x.responseText).items) || [];
      if (items.length && Array.isArray(W.countries)) {
        var apiById = {};
        items.forEach(function (d) { if (d && d.id) apiById[String(d.id)] = d; });

        function mergeCountry(base, d) {
          var c = Object.assign({}, base, d.details || {});
          ['name', 'flag', 'iso', 'city', 'intro', 'blurb', 'phone', 'email', 'hero'].forEach(function (k) {
            if (d[k]) c[k] = d[k];
          });
          c.id = d.id;
          c.x = d.map_x || base.x;
          c.y = d.map_y || base.y;
          var rep = Object.assign({}, base.rep || {});
          if (d.rep_name) rep.name = d.rep_name;
          if (d.rep_title) rep.title = d.rep_title;
          if (d.rep_photo) rep.photo = d.rep_photo;
          if (d.rep_bio) rep.bio = d.rep_bio;
          if (d.rep_email) rep.email = d.rep_email;
          if (d.rep_phone) rep.phone = d.rep_phone;
          if (rep.name) c.rep = rep;
          return c;
        }

        var staticCountries = W.countries.slice();
        var staticIds = {};
        var merged = staticCountries.map(function (base) {
          staticIds[String(base.id)] = true;
          var d = apiById[String(base.id)];
          return d ? mergeCountry(base, d) : base;
        });

        // Keep support for future CMS-managed offices that are not yet in content.js.
        items.forEach(function (d) {
          if (d && d.id && !staticIds[String(d.id)]) {
            staticIds[String(d.id)] = true;
            merged.push(mergeCountry({ gallery: [] }, d));
          }
        });

        W.countries = merged;
      }
    }
  } catch (e) { /* keep all static countries */ }

  // Document attachments on detail pages.
  var MAP = { 'event.html': 'events', 'program.html': 'programs', 'article.html': 'articles', 'company.html': 'companies' };
  var type = MAP[location.pathname.split('/').pop()];
  var id = new URLSearchParams(location.search).get('id');
  if (!type || !id) return;
  var ICON = { pdf: 'fa-file-pdf', doc: 'fa-file-word', docx: 'fa-file-word', xls: 'fa-file-excel', xlsx: 'fa-file-excel', ppt: 'fa-file-powerpoint', pptx: 'fa-file-powerpoint' };
  document.addEventListener('DOMContentLoaded', function () {
    fetch('/api/public/attachments/' + type + '/' + encodeURIComponent(id)).then(function (r) { return r.ok ? r.json() : { items: [] }; }).then(function (d) {
      if (!d.items || !d.items.length) return;
      var box = document.createElement('section'); box.className = 'cms-docs'; box.style.cssText = 'max-width:1100px;margin:28px auto;padding:0 18px';
      box.innerHTML = '<h2 style="font-size:1.25rem"><i class="fas fa-paperclip"></i> Documents &amp; Downloads</h2>' + d.items.map(function (a) {
        var kb = a.size > 1048576 ? (a.size / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(a.size / 1024)) + ' KB';
        return '<a href="' + esc(a.url) + (a.url.indexOf('/api/files/') === 0 ? '?download=1' : '') + '" download style="display:flex;gap:12px;align-items:center;padding:12px 14px;margin:8px 0;border:1px solid #cfe3dd;border-radius:10px;text-decoration:none;color:inherit;background:#fff">' +
          '<i class="fas ' + (ICON[a.ext] || 'fa-file') + '" style="font-size:26px;color:#0b6b5a"></i><span style="flex:1"><b>' + esc(a.title) + '</b>' + (a.description ? '<br><small>' + esc(a.description) + '</small>' : '') + '</span>' +
          '<small style="color:#5a726c">' + esc(a.ext.toUpperCase()) + ' · ' + kb + '</small><i class="fas fa-download"></i></a>';
      }).join('');
      // Detail pages re-render <main> asynchronously, which would wipe a block placed inside it. Place the
      // block after <main> and re-attach it if anything removes it.
      var place = function () {
        var m = document.querySelector('main');
        if (m && m.parentNode) m.parentNode.insertBefore(box, m.nextSibling); else document.body.appendChild(box);
      };
      place();
      new MutationObserver(function () { if (!document.body.contains(box)) place(); }).observe(document.body, { childList: true, subtree: true });
    }).catch(function () {});
  });
})();
