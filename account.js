/* Member dashboard. Members manage only their own submissions (server enforces
   submitted_by ownership) and their own profile. */
(function () {
  'use strict';
  const { api, esc, statusBadge, toast, guard, logout, initNav } = window.Dash;
  const msg = document.querySelector('[data-msg]');
  const modal = document.querySelector('[data-modal]');
  const modalBody = document.querySelector('[data-modal-body]');
  let ME = null;

  const FIELDS = {
    companies: [['name', 'Company name'], ['line', 'What you do'], ['category', 'Category'], ['country', 'Country'], ['intro', 'Description', 'textarea'], ['contact_person', 'Contact person'], ['contact_email', 'Contact email'], ['contact_phone', 'Contact phone']],
    opportunities: [['title', 'Title'], ['role', 'Looking for'], ['where_text', 'Location'], ['need', 'Details', 'textarea']],
  };
  const TITLE_KEY = { companies: 'name', opportunities: 'title' };

  function openModal(html) { modalBody.innerHTML = html; modal.classList.add('open'); }
  function closeModal() { modal.classList.remove('open'); }
  modal.addEventListener('click', (e) => { if (e.target === modal || e.target.closest('[data-close]')) closeModal(); });

  async function renderList(type) {
    const host = document.querySelector(`[data-list="${type}"]`);
    if (!host) return;
    host.innerHTML = '<p class="empty">Loading…</p>';
    try {
      const { items } = await api('GET', `/content/${type}`);
      if (!items.length) { host.innerHTML = '<p class="empty">Nothing submitted yet. New submissions are reviewed by an administrator.</p>'; return; }
      const tk = TITLE_KEY[type];
      host.innerHTML = `<table class="dash-tbl"><thead><tr><th>${esc(tk)}</th><th>Status</th><th></th></tr></thead><tbody>${items.map((it) => `
        <tr><td>${esc(it[tk] || '(untitled)')}</td><td>${statusBadge(it.approval_status)}</td>
        <td class="row-actions">
          <button class="dbtn dbtn-ghost dbtn-sm" data-edit="${esc(type)}" data-id="${esc(it.id)}"><i class="fas fa-pen"></i></button>
          <button class="dbtn dbtn-red dbtn-sm" data-del="${esc(type)}" data-id="${esc(it.id)}"><i class="fas fa-trash"></i></button>
        </td></tr>`).join('')}</tbody></table>`;
    } catch (e) { host.innerHTML = `<p class="empty">Error: ${esc(e.message)}</p>`; }
  }

  function contentForm(type, item) {
    const rows = FIELDS[type].map(([k, label, kind]) => {
      const v = item ? (item[k] == null ? '' : item[k]) : '';
      return kind === 'textarea'
        ? `<label>${esc(label)}</label><textarea name="${k}" rows="3">${esc(v)}</textarea>`
        : `<label>${esc(label)}</label><input name="${k}" value="${esc(v)}">`;
    }).join('');
    return `<h3>${item ? 'Edit' : 'New'} submission</h3>
      <p style="font-size:12px;color:#5a726c;">Your submission will be reviewed by an administrator before it appears publicly.</p>
      <form class="dash-form" data-content-form data-type="${esc(type)}" ${item ? `data-id="${esc(item.id)}"` : ''}>${rows}
        <div style="display:flex;gap:8px;margin-top:16px;"><button class="dbtn dbtn-green" type="submit">Submit</button><button class="dbtn dbtn-ghost" type="button" data-close>Cancel</button></div>
      </form>`;
  }

  async function renderNotifications() {
    const host = document.querySelector('[data-notifications]');
    host.innerHTML = '<p class="empty">Loading…</p>';
    try {
      const { notifications } = await api('GET', '/dashboard/notifications');
      if (!notifications.length) { host.innerHTML = '<p class="empty">No notifications.</p>'; return; }
      host.innerHTML = notifications.map((n) => `<div style="padding:10px 0;border-bottom:1px solid #e3ece8;">
        <strong>${esc(n.title)}</strong><div style="font-size:13px;color:#5a726c;">${esc(n.body || '')}</div>
        <small style="color:#90a29b;">${esc(n.created_at)}</small></div>`).join('');
    } catch (e) { host.innerHTML = `<p class="empty">Error: ${esc(e.message)}</p>`; }
  }

  function renderAccount() {
    const host = document.querySelector('[data-account]');
    host.innerHTML = `
      <form class="dash-form" data-profile-form style="margin-bottom:22px;">
        <div class="grid2"><div><label>Username</label><input name="username" value="${esc(ME.username)}"></div><div><label>Email</label><input name="email" value="${esc(ME.email)}"></div></div>
        <label>Full name</label><input name="fullName" value="${esc(ME.fullName || '')}">
        <button class="dbtn dbtn-green" type="submit" style="margin-top:12px;">Update profile</button>
      </form>
      <form class="dash-form" data-pw-form>
        <label>Current password</label><input type="password" name="currentPassword" required>
        <label>New password (min 8)</label><input type="password" name="newPassword" required minlength="8">
        <button class="dbtn dbtn-green" type="submit" style="margin-top:12px;">Change password</button>
      </form>`;
  }

  document.addEventListener('click', async (e) => {
    const nb = e.target.closest('[data-new]'); if (nb) { openModal(contentForm(nb.dataset.new, null)); return; }
    const ed = e.target.closest('[data-edit]');
    if (ed) { const { items } = await api('GET', `/content/${ed.dataset.edit}`); openModal(contentForm(ed.dataset.edit, items.find((x) => String(x.id) === ed.dataset.id))); return; }
    const dl = e.target.closest('[data-del]');
    if (dl) { if (!confirm('Delete this submission?')) return; try { await api('DELETE', `/content/${dl.dataset.del}/${dl.dataset.id}`); toast(msg, 'Deleted.'); renderList(dl.dataset.del); } catch (err) { toast(msg, err.message, 'err'); } return; }
  });

  document.addEventListener('submit', async (e) => {
    const cf = e.target.closest('[data-content-form]');
    if (cf) { e.preventDefault(); const p = Object.fromEntries(new FormData(cf).entries());
      try { if (cf.dataset.id) await api('PUT', `/content/${cf.dataset.type}/${cf.dataset.id}`, p); else await api('POST', `/content/${cf.dataset.type}`, p); closeModal(); toast(msg, 'Submitted for review.'); renderList(cf.dataset.type); } catch (err) { toast(msg, err.message, 'err'); } return; }
    const pf = e.target.closest('[data-profile-form]');
    if (pf) { e.preventDefault(); try { const r = await api('PATCH', '/auth/profile', Object.fromEntries(new FormData(pf).entries())); ME.username = r.user.username; ME.email = r.user.email; toast(msg, 'Profile updated.'); } catch (err) { toast(msg, err.message, 'err'); } return; }
    const pw = e.target.closest('[data-pw-form]');
    if (pw) { e.preventDefault(); try { await api('POST', '/auth/change-password', Object.fromEntries(new FormData(pw).entries())); pw.reset(); toast(msg, 'Password changed.'); } catch (err) { toast(msg, err.message, 'err'); } return; }
  });

  async function loadOverview() {
    try {
      const { stats } = await api('GET', '/dashboard/stats');
      const cards = [['companies', 'My companies'], ['opportunities', 'My proposals'], ['unreadNotifications', 'Unread alerts']];
      document.querySelector('[data-stats]').innerHTML = cards.filter(([k]) => stats[k] !== undefined)
        .map(([k, l]) => `<div class="stat-card"><b>${stats[k]}</b><span>${l}</span></div>`).join('');
    } catch (_) {}
  }

  window.onDashView = (view) => {
    if (FIELDS[view]) renderList(view);
    else if (view === 'overview') loadOverview();
    else if (view === 'notifications') renderNotifications();
    else if (view === 'account') renderAccount();
  };

  (async () => {
    ME = await guard(['member']);
    if (!ME) return;
    document.querySelector('[data-who]').textContent = ME.username;
    const nameEl = document.querySelector('[data-name]'); if (nameEl) nameEl.textContent = ME.username;
    document.querySelector('[data-logout]').addEventListener('click', (e) => { e.preventDefault(); logout(); });
    initNav();
    loadOverview();
  })();
})();
