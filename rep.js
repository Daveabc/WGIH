/* Country Representative dashboard. Country scoping is enforced by the server;
   this UI simply never offers cross-country actions. */
(function () {
  'use strict';
  const { api, esc, statusBadge, toast, guard, logout, initNav } = window.Dash;
  const msg = document.querySelector('[data-msg]');
  const modal = document.querySelector('[data-modal]');
  const modalBody = document.querySelector('[data-modal-body]');
  let ME = null;

  // Rep-editable content types (country-scoped). No country_id field — the
  // server forces it to the rep's own country.
  const FIELDS = {
    companies: [['name', 'Name'], ['line', 'Tagline'], ['category', 'Category'], ['image', 'Image URL'], ['intro', 'Intro', 'textarea'], ['contact_person', 'Contact person'], ['contact_email', 'Contact email'], ['contact_phone', 'Contact phone']],
    opportunities: [['title', 'Title'], ['role', 'Role'], ['where_text', 'Where'], ['need', 'Need', 'textarea']],
    programs: [['title', 'Title'], ['summary', 'Summary', 'textarea'], ['organizer', 'Organizer'], ['dates', 'Dates'], ['mode', 'Mode'], ['funding', 'Funding'], ['image', 'Image URL']],
    events: [['title', 'Title'], ['date', 'Date'], ['where_text', 'Where'], ['status', 'Status'], ['image', 'Image URL'], ['summary', 'Summary', 'textarea']],
    articles: [['title', 'Title'], ['cat', 'Category'], ['date', 'Date'], ['image', 'Image URL'], ['body', 'Body', 'textarea']],
    announcements: [['title', 'Title'], ['body', 'Body', 'textarea'], ['link', 'Link']],
    galleries: [['title', 'Title'], ['image', 'Image URL'], ['caption', 'Caption']],
  };
  const TITLE_KEY = { companies: 'name', opportunities: 'title', programs: 'title', events: 'title', articles: 'title', announcements: 'title', galleries: 'title' };

  function openModal(html) { modalBody.innerHTML = html; modal.classList.add('open'); }
  function closeModal() { modal.classList.remove('open'); }
  modal.addEventListener('click', (e) => { if (e.target === modal || e.target.closest('[data-close]')) closeModal(); });

  async function renderList(type) {
    const host = document.querySelector(`[data-list="${type}"]`);
    if (!host) return;
    host.innerHTML = '<p class="empty">Loading…</p>';
    try {
      const { items } = await api('GET', `/content/${type}`);
      if (!items.length) { host.innerHTML = '<p class="empty">No records yet. Use “Add” to submit — new items go to an admin for approval.</p>'; return; }
      const tk = TITLE_KEY[type];
      host.innerHTML = `<table class="dash-tbl"><thead><tr><th>${esc(tk)}</th><th>Status</th><th>Published</th><th></th></tr></thead><tbody>${items.map((it) => `
        <tr><td>${esc(it[tk] || '(untitled)')}</td><td>${statusBadge(it.approval_status)}</td><td>${it.published ? 'Yes' : 'No'}</td>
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
    return `<h3>${item ? 'Edit' : 'New'} ${esc(type)}</h3>
      <p style="font-size:12px;color:#5a726c;">Submissions are reviewed by an administrator before appearing on the public site.</p>
      <form class="dash-form" data-content-form data-type="${esc(type)}" ${item ? `data-id="${esc(item.id)}"` : ''}>${rows}
        <div style="display:flex;gap:8px;margin-top:16px;"><button class="dbtn dbtn-green" type="submit">Save</button><button class="dbtn dbtn-ghost" type="button" data-close>Cancel</button></div>
      </form>`;
  }

  // Country profile editor
  async function renderCountryForm() {
    const host = document.querySelector('[data-country-form]');
    host.innerHTML = '<p class="empty">Loading…</p>';
    try {
      const { country } = await api('GET', `/countries/${ME.countryId}`);
      host.innerHTML = `<form class="dash-form" data-country-profile>
        <div class="grid2"><div><label>Name</label><input name="name" value="${esc(country.name)}"></div><div><label>City</label><input name="city" value="${esc(country.city || '')}"></div></div>
        <label>Blurb</label><input name="blurb" value="${esc(country.blurb || '')}">
        <label>Intro</label><textarea name="intro" rows="3">${esc(country.intro || '')}</textarea>
        <div class="grid2"><div><label>Phone</label><input name="phone" value="${esc(country.phone || '')}"></div><div><label>Email</label><input name="email" value="${esc(country.email || '')}"></div></div>
        <label>Banner image</label><input name="hero" value="${esc(country.hero || '')}">
        <h4 style="margin:16px 0 4px">Representative profile</h4>
        <div class="grid2"><div><label>Full name</label><input name="rep_name" value="${esc(country.rep_name || '')}"></div><div><label>Title</label><input name="rep_title" value="${esc(country.rep_title || '')}"></div></div>
        <label>Biography</label><textarea name="rep_bio" rows="3">${esc(country.rep_bio || '')}</textarea>
        <label>Photograph</label><input name="rep_photo" value="${esc(country.rep_photo || '')}">
        <div class="grid2"><div><label>Public email</label><input name="rep_email" value="${esc(country.rep_email || '')}"></div><div><label>Public phone</label><input name="rep_phone" value="${esc(country.rep_phone || '')}"></div></div>
        <label style="display:flex;gap:6px;align-items:center"><input type="checkbox" name="public_contact" value="1" ${country.public_contact ? 'checked' : ''}> Show my email/phone publicly</label>
        <button class="dbtn dbtn-green" type="submit" style="margin-top:14px;">Save profile</button>
      </form>`;
    } catch (e) { host.innerHTML = `<p class="empty">Error: ${esc(e.message)}</p>`; }
  }

  // Account editor
  function renderAccount() {
    const host = document.querySelector('[data-account]');
    host.innerHTML = `
      <form class="dash-form" data-profile-form style="margin-bottom:22px;">
        <div class="grid2"><div><label>Username</label><input name="username" value="${esc(ME.username)}"></div><div><label>Email</label><input name="email" value="${esc(ME.email)}"></div></div>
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
    if (dl) { if (!confirm('Delete this record?')) return; try { await api('DELETE', `/content/${dl.dataset.del}/${dl.dataset.id}`); toast(msg, 'Deleted.'); renderList(dl.dataset.del); } catch (err) { toast(msg, err.message, 'err'); } return; }
  });

  document.addEventListener('submit', async (e) => {
    const cf = e.target.closest('[data-content-form]');
    if (cf) { e.preventDefault(); const p = Object.fromEntries(new FormData(cf).entries());
      try { if (cf.dataset.id) await api('PUT', `/content/${cf.dataset.type}/${cf.dataset.id}`, p); else await api('POST', `/content/${cf.dataset.type}`, p); closeModal(); toast(msg, 'Saved — pending admin approval.'); renderList(cf.dataset.type); } catch (err) { toast(msg, err.message, 'err'); } return; }
    const cp = e.target.closest('[data-country-profile]');
    if (cp) { e.preventDefault(); try { const body = Object.fromEntries(new FormData(cp).entries()); body.public_contact = body.public_contact ? 1 : 0; await api('PUT', `/countries/${ME.countryId}`, body); toast(msg, 'Country profile saved.'); } catch (err) { toast(msg, err.message, 'err'); } return; }
    const pf = e.target.closest('[data-profile-form]');
    if (pf) { e.preventDefault(); try { const r = await api('PATCH', '/auth/profile', Object.fromEntries(new FormData(pf).entries())); ME.username = r.user.username; ME.email = r.user.email; toast(msg, 'Profile updated.'); } catch (err) { toast(msg, err.message, 'err'); } return; }
    const pw = e.target.closest('[data-pw-form]');
    if (pw) { e.preventDefault(); try { await api('POST', '/auth/change-password', Object.fromEntries(new FormData(pw).entries())); pw.reset(); toast(msg, 'Password changed.'); } catch (err) { toast(msg, err.message, 'err'); } return; }
  });

  async function loadOverview() {
    try {
      const { stats } = await api('GET', '/dashboard/stats');
      const cards = [['companies', 'Companies'], ['events', 'Events'], ['opportunities', 'Opportunities'], ['pending', 'Pending review']];
      document.querySelector('[data-stats]').innerHTML = cards.filter(([k]) => stats[k] !== undefined)
        .map(([k, l]) => `<div class="stat-card"><b>${stats[k]}</b><span>${l}</span></div>`).join('');
    } catch (_) {}
  }

  window.onDashView = (view) => {
    if (FIELDS[view]) renderList(view);
    else if (view === 'overview') loadOverview();
    else if (view === 'profile-country') renderCountryForm();
    else if (view === 'account') renderAccount();
  };

  (async () => {
    ME = await guard(['country_rep']);
    if (!ME) return;
    document.querySelector('[data-who]').textContent = `${ME.username} · ${ME.countryId || 'no country'}`;
    const lbl = document.querySelector('[data-country-label]'); if (lbl) lbl.textContent = ME.countryId ? `— ${ME.countryId}` : '';
    document.querySelector('[data-logout]').addEventListener('click', (e) => { e.preventDefault(); logout(); });
    initNav();
    loadOverview();
  })();
})();
