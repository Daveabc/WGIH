/* Admin dashboard logic. Connects to the live API; all data is real. */
(function () {
  'use strict';
  const { api, esc, statusBadge, toast, guard, logout, initNav } = window.Dash;
  const msg = document.querySelector('[data-msg]');
  const modal = document.querySelector('[data-modal]');
  const modalBody = document.querySelector('[data-modal-body]');

  // Field definitions per content type (label + input type). Keep aligned with
  // the server contentTypes whitelist.
  const FIELDS = {
    companies: [['name', 'Name'], ['line', 'Tagline'], ['category', 'Category'], ['country', 'Country'], ['iso', 'ISO'], ['country_id', 'Country ID'], ['image', 'Image URL'], ['intro', 'Intro', 'textarea'], ['price', 'Price']],
    investors: [['name', 'Name'], ['headline', 'Headline'], ['country', 'Country'], ['country_id', 'Country ID'], ['photo', 'Photo URL'], ['background', 'Background', 'textarea'], ['budget_range', 'Budget range']],
    programs: [['title', 'Title'], ['summary', 'Summary', 'textarea'], ['organizer', 'Organizer'], ['dates', 'Dates'], ['country', 'Country'], ['country_id', 'Country ID'], ['mode', 'Mode'], ['funding', 'Funding'], ['image', 'Image URL']],
    events: [['title', 'Title'], ['date', 'Date'], ['where_text', 'Where'], ['status', 'Status'], ['country_id', 'Country ID'], ['image', 'Image URL'], ['summary', 'Summary', 'textarea']],
    articles: [['title', 'Title'], ['cat', 'Category'], ['date', 'Date'], ['country_id', 'Country ID'], ['image', 'Image URL'], ['body', 'Body', 'textarea']],
    announcements: [['title', 'Title'], ['body', 'Body', 'textarea'], ['link', 'Link'], ['starts_at', 'Starts'], ['ends_at', 'Ends'], ['country_id', 'Country ID']],
    opportunities: [['title', 'Title'], ['role', 'Role'], ['where_text', 'Where'], ['need', 'Need', 'textarea'], ['country_id', 'Country ID']],
    partners: [['name', 'Name'], ['logo', 'Logo URL'], ['url', 'Website'], ['category', 'Category']],
    hero_slides: [['image', 'Image URL'], ['heading', 'Heading'], ['subheading', 'Subheading'], ['primary_label', 'Button 1 label'], ['primary_href', 'Button 1 link'], ['secondary_label', 'Button 2 label'], ['secondary_href', 'Button 2 link']],
  };
  const TITLE_KEY = { companies: 'name', investors: 'name', programs: 'title', events: 'title', articles: 'title', announcements: 'title', opportunities: 'title', partners: 'name', hero_slides: 'heading' };

  function openModal(html) { modalBody.innerHTML = html; modal.classList.add('open'); }
  function closeModal() { modal.classList.remove('open'); }
  modal.addEventListener('click', (e) => { if (e.target === modal || e.target.closest('[data-close]')) closeModal(); });

  // ---------- Generic content list ----------
  async function renderList(type) {
    const host = document.querySelector(`[data-list="${type}"]`);
    if (!host) return;
    host.innerHTML = '<p class="empty">Loading…</p>';
    try {
      const { items } = await api('GET', `/content/${type}`);
      if (!items.length) { host.innerHTML = '<p class="empty">No records yet.</p>'; return; }
      const tk = TITLE_KEY[type];
      const showStatus = items[0] && items[0].approval_status !== undefined;
      host.innerHTML = `<table class="dash-tbl"><thead><tr><th>${esc(tk)}</th>${showStatus ? '<th>Status</th>' : ''}<th>Published</th><th></th></tr></thead><tbody>${items.map((it) => `
        <tr>
          <td>${esc(it[tk] || '(untitled)')}</td>
          ${showStatus ? `<td>${statusBadge(it.approval_status)}</td>` : ''}
          <td>${it.published ? 'Yes' : 'No'}</td>
          <td class="row-actions">
            <button class="dbtn dbtn-ghost dbtn-sm" data-edit="${esc(type)}" data-id="${esc(it.id)}"><i class="fas fa-pen"></i></button>
            <button class="dbtn ${it.published ? 'dbtn-amber' : 'dbtn-green'} dbtn-sm" data-pub="${esc(type)}" data-id="${esc(it.id)}" data-val="${it.published ? 0 : 1}">${it.published ? 'Unpublish' : 'Publish'}</button>
            <button class="dbtn dbtn-red dbtn-sm" data-del="${esc(type)}" data-id="${esc(it.id)}"><i class="fas fa-trash"></i></button>
          </td>
        </tr>`).join('')}</tbody></table>`;
    } catch (e) { host.innerHTML = `<p class="empty">Error: ${esc(e.message)}</p>`; }
  }

  function contentForm(type, item) {
    const fields = FIELDS[type];
    const rows = fields.map(([k, label, kind]) => {
      const v = item ? (item[k] == null ? '' : item[k]) : '';
      if (kind === 'textarea') return `<label>${esc(label)}</label><textarea name="${k}" rows="3">${esc(v)}</textarea>`;
      return `<label>${esc(label)}</label><input name="${k}" value="${esc(v)}">`;
    }).join('');
    return `<h3>${item ? 'Edit' : 'New'} ${esc(type)}</h3>
      <form class="dash-form" data-content-form data-type="${esc(type)}" ${item ? `data-id="${esc(item.id)}"` : ''}>
        ${rows}
        <div style="display:flex;gap:8px;margin-top:16px;">
          <button class="dbtn dbtn-green" type="submit">Save</button>
          <button class="dbtn dbtn-ghost" type="button" data-close>Cancel</button>
        </div>
      </form>`;
  }

  // ---------- Event delegation ----------
  document.addEventListener('click', async (e) => {
    const newBtn = e.target.closest('[data-new]');
    if (newBtn) { openModal(contentForm(newBtn.dataset.new, null)); return; }
    const edit = e.target.closest('[data-edit]');
    if (edit) {
      const { items } = await api('GET', `/content/${edit.dataset.edit}`);
      const item = items.find((x) => String(x.id) === edit.dataset.id);
      openModal(contentForm(edit.dataset.edit, item));
      return;
    }
    const pub = e.target.closest('[data-pub]');
    if (pub) {
      try { await api('PATCH', `/content/${pub.dataset.pub}/${pub.dataset.id}/status`, { published: Number(pub.dataset.val) }); toast(msg, 'Updated.'); renderList(pub.dataset.pub); }
      catch (err) { toast(msg, err.message, 'err'); }
      return;
    }
    const del = e.target.closest('[data-del]');
    if (del) {
      if (!confirm('Delete this record? This cannot be undone.')) return;
      try { await api('DELETE', `/content/${del.dataset.del}/${del.dataset.id}`); toast(msg, 'Deleted.'); renderList(del.dataset.del); }
      catch (err) { toast(msg, err.message, 'err'); }
      return;
    }
  });

  document.addEventListener('submit', async (e) => {
    const form = e.target.closest('[data-content-form]');
    if (!form) return;
    e.preventDefault();
    const type = form.dataset.type;
    const id = form.dataset.id;
    const payload = Object.fromEntries(new FormData(form).entries());
    try {
      if (id) await api('PUT', `/content/${type}/${id}`, payload);
      else await api('POST', `/content/${type}`, payload);
      closeModal(); toast(msg, 'Saved.'); renderList(type);
    } catch (err) { toast(msg, err.message, 'err'); }
  });

  // Exposed for nav switching (defined in part 2).
  window.__adminRenderList = renderList;
  window.__adminOpenModal = openModal;
  window.__adminCloseModal = closeModal;
  window.__adminMsg = msg;

  // Boot
  (async () => {
    const user = await guard(['admin', 'super_admin']);
    if (!user) return;
    document.querySelector('[data-who]').textContent = `${user.username} (${user.role})`;
    document.querySelector('[data-logout]').addEventListener('click', (e) => { e.preventDefault(); logout(); });
    initNav();
    window.__adminInitExtras && window.__adminInitExtras();
    loadOverview();
  })();

  async function loadOverview() {
    try {
      const { stats } = await api('GET', '/dashboard/stats');
      const cards = [
        ['users', 'Users'], ['countries', 'Countries'], ['pending', 'Pending approvals'],
        ['companies', 'Companies'], ['events', 'Events'], ['news', 'News'],
      ];
      document.querySelector('[data-stats]').innerHTML = cards
        .filter(([k]) => stats[k] !== undefined)
        .map(([k, label]) => `<div class="stat-card"><b>${stats[k]}</b><span>${label}</span></div>`).join('');
    } catch (_) {}
  }
  window.__adminLoadOverview = loadOverview;

  // View switch hook
  window.onDashView = (view) => {
    if (FIELDS[view]) renderList(view);
    else if (view === 'overview') loadOverview();
    else if (window.__adminViewHandlers && window.__adminViewHandlers[view]) window.__adminViewHandlers[view]();
  };
})();
