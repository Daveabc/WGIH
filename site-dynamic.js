/* Progressive enhancement for the public homepage.
 *
 * If the backend API is reachable AND has published content, this script
 * replaces matching static sections with live data. If the API is absent
 * (e.g. the static-only Vercel preview) or returns nothing, the existing
 * static markup is left exactly as-is. It never throws into the page and
 * never blocks rendering — content.js and the static homepage keep working.
 */
(function () {
  'use strict';

  async function getJSON(path) {
    try {
      const res = await fetch(path, { credentials: 'omit' });
      if (!res.ok) return null;
      return await res.json();
    } catch (_) {
      return null; // API not available — stay static.
    }
  }

  // Enhance the "Pulse News Today" sidebar with published articles.
  async function enhanceNews() {
    const list = document.querySelector('.news-sidebar .news-list');
    if (!list || window.WGIH_HOME_CMS) return;
    const data = await getJSON('/api/public/articles');
    if (!data || !data.ok || !data.items || !data.items.length) return; // keep static

    const items = data.items.slice(0, 3);
    list.innerHTML = items.map((a) => {
      const img = a.image || 'images/news-1.jpg';
      const date = a.date || '';
      return `<a class="news-item" href="article.html?id=${encodeURIComponent(a.id)}" style="text-decoration:none;color:inherit;">
          <img src="${img}" alt="News">
          <div class="news-content">
            <div class="news-date">${escapeHtml(date)}</div>
            <h4>${escapeHtml(a.title)}</h4>
          </div>
          <i class="fas fa-arrow-right"></i>
        </a>`;
    }).join('');
  }

  // Enhance announcements: if there are published announcements, show the most
  // recent as a slim banner above the main content (only if a mount exists).
  async function enhanceAnnouncements() {
    const main = document.querySelector('.main-content');
    if (!main || window.WGIH_HOME_CMS) return;
    const data = await getJSON('/api/public/announcements');
    if (!data || !data.ok || !data.items || !data.items.length) return;
    const a = data.items[0];
    const bar = document.createElement('div');
    bar.style.cssText = 'background:#e8f6ee;border-left:4px solid #0b6e4f;padding:10px 16px;margin:0 0 10px;border-radius:8px;font-size:14px;color:#16324a;';
    bar.innerHTML = `<i class="fas fa-bullhorn" style="color:#0b6e4f;margin-right:8px;"></i>${escapeHtml(a.title)}` +
      (a.link ? ` <a href="${a.link}" style="color:#0b6e4f;font-weight:700;">Learn more</a>` : '');
    main.insertBefore(bar, main.firstChild);
  }

  function escapeHtml(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  document.addEventListener('DOMContentLoaded', () => {
    enhanceNews();
    enhanceAnnouncements();
  });
})();
