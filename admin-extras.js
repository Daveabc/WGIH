/* Admin dashboard — users, countries, approvals, homepage sections.
   Loaded after admin.js; uses the hooks it exposes. */
(function () {
  'use strict';
  const { api, esc, statusBadge, toast } = window.Dash;
  const msg = window.__adminMsg;
  const openModal = window.__adminOpenModal;
  const closeModal = window.__adminCloseModal;

  const CONTENT_APPROVABLE = ['companies', 'investors', 'programs', 'events', 'articles', 'announcements', 'galleries', 'opportunities'];

  // Cache of countries for the dynamic assignment dropdowns. Refreshed whenever
  // the Users view loads so newly-added countries appear immediately.
  let COUNTRIES = [];
  async function refreshCountries() {
    try { COUNTRIES = (await api('GET', '/countries')).countries || []; } catch (_) { COUNTRIES = []; }
    return COUNTRIES;
  }
  function countryOptions(selected) {
    const opts = COUNTRIES.map((c) => `<option value="${esc(c.id)}" ${c.id === selected ? 'selected' : ''}>${esc(c.name)} (${esc(c.id)})</option>`).join('');
    return `<option value="">— none —</option>${opts}`;
  }

  // ---------- Users ----------
  async function renderUsers() {
    const host = document.querySelector('[data-users]');
    host.innerHTML = '<p class="empty">Loading…</p>';
    try {
      await refreshCountries();
      const { users } = await api('GET', '/users');
      host.innerHTML = `<table class="dash-tbl"><thead><tr><th>Username</th><th>Email</th><th>Role</th><th>Country</th><th>Status</th><th></th></tr></thead><tbody>${users.map((u) => `
        <tr>
          <td>${esc(u.username)}</td><td>${esc(u.email)}</td><td>${esc(u.role)}</td><td>${esc(u.country_id || '—')}</td>
          <td><span class="badge-status ${u.status === 'active' ? 'approved' : 'rejected'}">${esc(u.status)}</span></td>
          <td class="row-actions">
            <button class="dbtn dbtn-ghost dbtn-sm" data-edit-user="${u.id}"><i class="fas fa-pen"></i></button>
            <button class="dbtn ${u.status === 'active' ? 'dbtn-amber' : 'dbtn-green'} dbtn-sm" data-user-status="${u.id}" data-val="${u.status === 'active' ? 'suspended' : 'active'}">${u.status === 'active' ? 'Suspend' : 'Activate'}</button>
            <button class="dbtn dbtn-red dbtn-sm" data-del-user="${u.id}" data-username="${esc(u.username)}"><i class="fas fa-trash"></i></button>
          </td>
        </tr>`).join('')}</tbody></table>`;
    } catch (e) { host.innerHTML = `<p class="empty">Error: ${esc(e.message)}</p>`; }
  }

  function newUserForm() {
    return `<h3>Create account</h3>
      <form class="dash-form" data-new-user-form>
        <div class="grid2"><div><label>Username</label><input name="username" required></div><div><label>Email</label><input name="email" type="email" required></div></div>
        <label>Temporary password (min 8)</label><input name="tempPassword" required minlength="8">
        <div class="grid2">
          <div><label>Role</label><select name="role"><option value="member">Member</option><option value="country_rep">Country Representative</option><option value="admin">Admin</option></select></div>
          <div><label>Assigned country (representatives)</label><select name="countryId">${countryOptions('')}</select></div>
        </div>
        <p style="font-size:12px;color:#5a726c;margin-top:8px;">A representative can be assigned to any country above and can log in immediately. The account must change this password at first login.</p>
        <div style="display:flex;gap:8px;margin-top:14px;"><button class="dbtn dbtn-green" type="submit">Create</button><button class="dbtn dbtn-ghost" type="button" data-close>Cancel</button></div>
      </form>`;
  }

  function editUserForm(u) {
    const isRep = u.role === 'country_rep';
    return `<h3>Edit account — ${esc(u.username)}</h3>
      <form class="dash-form" data-edit-user-form data-id="${u.id}" data-role="${esc(u.role)}">
        <div class="grid2"><div><label>Username</label><input name="username" value="${esc(u.username)}" required></div><div><label>Email</label><input name="email" value="${esc(u.email)}" required></div></div>
        <label>Full name</label><input name="fullName" value="${esc(u.full_name || '')}">
        ${isRep ? `<label>Assigned country</label><select name="countryId">${countryOptions(u.country_id)}</select>
        <p style="font-size:12px;color:#5a726c;margin-top:6px;">Changing the country moves which country's data this representative manages. It does not delete any country office or content.</p>` : ''}
        <div style="display:flex;gap:8px;margin-top:14px;"><button class="dbtn dbtn-green" type="submit">Save</button><button class="dbtn dbtn-ghost" type="button" data-close>Cancel</button></div>
      </form>`;
  }

  // ---------- Countries ----------
  async function renderCountries() {
    const host = document.querySelector('[data-countries]');
    host.innerHTML = '<p class="empty">Loading…</p>';
    try {
      const { countries } = await api('GET', '/countries');
      host.innerHTML = `<table class="dash-tbl"><thead><tr><th>ID</th><th>Name</th><th>Rep (user id)</th><th>Published</th><th></th></tr></thead><tbody>${countries.map((c) => `
        <tr><td>${esc(c.id)}</td><td>${esc(c.name)}</td><td>${esc(c.rep_user_id || '—')}</td><td>${c.published ? 'Yes' : 'No'}</td>
        <td class="row-actions"><button class="dbtn dbtn-ghost dbtn-sm" data-edit-country="${esc(c.id)}"><i class="fas fa-pen"></i></button></td></tr>`).join('')}</tbody></table>`;
    } catch (e) { host.innerHTML = `<p class="empty">Error: ${esc(e.message)}</p>`; }
  }

  function countryForm(c) {
    return `<h3>${c ? 'Edit' : 'Add'} country</h3>
      <form class="dash-form" data-country-form ${c ? `data-id="${esc(c.id)}"` : ''}>
        <div class="grid2"><div><label>ID (slug)</label><input name="id" value="${esc(c ? c.id : '')}" ${c ? 'readonly' : ''} placeholder="ethiopia"></div><div><label>Name</label><input name="name" value="${esc(c ? c.name : '')}" required></div></div>
        <div class="grid2"><div><label>ISO</label><input name="iso" value="${esc(c ? c.iso : '')}"></div><div><label>City</label><input name="city" value="${esc(c ? c.city : '')}"></div></div>
        <label>Blurb</label><input name="blurb" value="${esc(c ? c.blurb : '')}">
        <label>Intro</label><textarea name="intro" rows="2">${esc(c ? c.intro : '')}</textarea>
        <div class="grid2"><div><label>Phone</label><input name="phone" value="${esc(c ? c.phone : '')}"></div><div><label>Email</label><input name="email" value="${esc(c ? c.email : '')}"></div></div>
        <label>Representative (user id)</label><input name="rep_user_id" value="${esc(c ? (c.rep_user_id || '') : '')}" placeholder="numeric user id">
        <div style="display:flex;gap:8px;margin-top:14px;"><button class="dbtn dbtn-green" type="submit">Save</button><button class="dbtn dbtn-ghost" type="button" data-close>Cancel</button></div>
      </form>`;
  }

  // ---------- Approvals ----------
  async function renderApprovals() {
    const host = document.querySelector('[data-approvals]');
    host.innerHTML = '<p class="empty">Loading…</p>';
    const rows = [];
    for (const type of CONTENT_APPROVABLE) {
      try {
        const { items } = await api('GET', `/content/${type}?status=pending`);
        for (const it of items) rows.push({ type, it });
      } catch (_) {}
    }
    if (!rows.length) { host.innerHTML = '<p class="empty">Nothing awaiting review. 🎉</p>'; return; }
    host.innerHTML = `<table class="dash-tbl"><thead><tr><th>Type</th><th>Title</th><th>Country</th><th>Status</th><th></th></tr></thead><tbody>${rows.map(({ type, it }) => `
      <tr><td>${esc(type)}</td><td>${esc(it.name || it.title || '(untitled)')}</td><td>${esc(it.country_id || '—')}</td><td>${statusBadge(it.approval_status)}</td>
      <td class="row-actions">
        <button class="dbtn dbtn-green dbtn-sm" data-approve="${esc(type)}" data-id="${esc(it.id)}">Approve</button>
        <button class="dbtn dbtn-red dbtn-sm" data-reject="${esc(type)}" data-id="${esc(it.id)}">Reject</button>
      </td></tr>`).join('')}</tbody></table>`;
  }

  // ---------- Homepage sections ----------
  async function renderHomepage() {
    const host = document.querySelector('[data-homepage]');
    host.innerHTML = '<p class="empty">Loading…</p>';
    try {
      const { sections } = await api('GET', '/dashboard/homepage-sections');
      host.innerHTML = `<table class="dash-tbl"><thead><tr><th>Section</th><th>Order</th><th>Visible</th><th></th></tr></thead><tbody>${sections.map((s) => `
        <tr><td>${esc(s.title || s.section_key)}</td><td>${s.display_order}</td><td>${s.visible ? 'Yes' : 'No'}</td>
        <td class="row-actions"><button class="dbtn ${s.visible ? 'dbtn-amber' : 'dbtn-green'} dbtn-sm" data-section="${esc(s.section_key)}" data-val="${s.visible ? 0 : 1}">${s.visible ? 'Hide' : 'Show'}</button></td></tr>`).join('')}</tbody></table>`;
    } catch (e) { host.innerHTML = `<p class="empty">Error: ${esc(e.message)}</p>`; }
  }

  // ---------- Delegated events for extras ----------
  document.addEventListener('click', async (e) => {
    if (e.target.closest('[data-new-user]')) { openModal(newUserForm()); return; }
    if (e.target.closest('[data-new-country]')) { openModal(countryForm(null)); return; }
    const ec = e.target.closest('[data-edit-country]');
    if (ec) { const { countries } = await api('GET', '/countries'); openModal(countryForm(countries.find((c) => c.id === ec.dataset.editCountry))); return; }
    const us = e.target.closest('[data-user-status]');
    if (us) { try { await api('PATCH', `/users/${us.dataset.userStatus}/status`, { status: us.dataset.val }); toast(msg, 'Updated.'); renderUsers(); } catch (err) { toast(msg, err.message, 'err'); } return; }
    const eu = e.target.closest('[data-edit-user]');
    if (eu) { try { await refreshCountries(); const { user } = await api('GET', `/users/${eu.dataset.editUser}`); openModal(editUserForm(user)); } catch (err) { toast(msg, err.message, 'err'); } return; }
    const du = e.target.closest('[data-del-user]');
    if (du) {
      if (!confirm(`Delete account "${du.dataset.username}"? The account is removed, but their country office and any content are preserved.`)) return;
      try { await api('DELETE', `/users/${du.dataset.delUser}`); toast(msg, 'Account deleted. Country data and content preserved.'); renderUsers(); } catch (err) { toast(msg, err.message, 'err'); }
      return;
    }
    const ap = e.target.closest('[data-approve]');
    if (ap) { try { await api('PATCH', `/content/${ap.dataset.approve}/${ap.dataset.id}/status`, { approvalStatus: 'approved', published: 1 }); toast(msg, 'Approved.'); renderApprovals(); } catch (err) { toast(msg, err.message, 'err'); } return; }
    const rj = e.target.closest('[data-reject]');
    if (rj) { try { await api('PATCH', `/content/${rj.dataset.reject}/${rj.dataset.id}/status`, { approvalStatus: 'rejected', published: 0 }); toast(msg, 'Rejected.'); renderApprovals(); } catch (err) { toast(msg, err.message, 'err'); } return; }
    const sec = e.target.closest('[data-section]');
    if (sec) { try { await api('PUT', `/dashboard/homepage-sections/${sec.dataset.section}`, { visible: Number(sec.dataset.val) }); toast(msg, 'Updated.'); renderHomepage(); } catch (err) { toast(msg, err.message, 'err'); } return; }
  });

  document.addEventListener('submit', async (e) => {
    const nu = e.target.closest('[data-new-user-form]');
    if (nu) {
      e.preventDefault();
      const p = Object.fromEntries(new FormData(nu).entries());
      try { await api('POST', '/users', p); closeModal(); toast(msg, 'Account created — the user can log in now.'); renderUsers(); } catch (err) { toast(msg, err.message, 'err'); }
      return;
    }
    const euf = e.target.closest('[data-edit-user-form]');
    if (euf) {
      e.preventDefault();
      const p = Object.fromEntries(new FormData(euf).entries());
      try { await api('PUT', `/users/${euf.dataset.id}`, p); closeModal(); toast(msg, 'Account updated.'); renderUsers(); } catch (err) { toast(msg, err.message, 'err'); }
      return;
    }
    const cf = e.target.closest('[data-country-form]');
    if (cf) {
      e.preventDefault();
      const p = Object.fromEntries(new FormData(cf).entries());
      if (p.rep_user_id === '') delete p.rep_user_id;
      try {
        if (cf.dataset.id) await api('PUT', `/countries/${cf.dataset.id}`, p);
        else await api('POST', '/countries', p);
        closeModal(); toast(msg, 'Saved.'); renderCountries();
      } catch (err) { toast(msg, err.message, 'err'); }
      return;
    }
  });

  // Register view handlers consumed by admin.js onDashView.
  window.__adminViewHandlers = {
    users: renderUsers,
    countries: renderCountries,
    approvals: renderApprovals,
    homepage: renderHomepage,
  };
})();
