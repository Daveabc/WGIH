/* WGIH frontend auth — progressive enhancement for the Login/Register header
   buttons. Talks to the Node/Express API at /api/* (same origin, behind Nginx).
   No framework; reuses the existing .modal/.sheet styles.

   If the API is unreachable (e.g. the static-only Vercel preview), the buttons
   fail gracefully with a clear message rather than throwing. */

(function () {
  'use strict';

  const API = '/api';
  let csrfToken = null;

  async function getCsrf() {
    if (csrfToken) return csrfToken;
    const res = await fetch(`${API}/csrf-token`, { credentials: 'include' });
    if (!res.ok) throw new Error('csrf');
    csrfToken = (await res.json()).csrfToken;
    return csrfToken;
  }

  async function api(method, pathname, body) {
    const headers = { 'Content-Type': 'application/json' };
    if (method !== 'GET') headers['x-csrf-token'] = await getCsrf();
    const res = await fetch(`${API}${pathname}`, {
      method,
      headers,
      credentials: 'include',
      body: body ? JSON.stringify(body) : undefined,
    });
    let data = {};
    try { data = await res.json(); } catch (_) { /* no body */ }
    if (!res.ok) throw Object.assign(new Error(data.message || 'Request failed'), { data, status: res.status });
    return data;
  }

  // ---- Modal construction (built once, reused) ----
  function ensureModal() {
    let modal = document.getElementById('auth-modal');
    if (modal) return modal;
    modal = document.createElement('div');
    modal.id = 'auth-modal';
    modal.className = 'modal';
    modal.innerHTML = `
      <div class="sheet" role="dialog" aria-modal="true" aria-labelledby="auth-title">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;">
          <h3 id="auth-title" style="margin:0;"></h3>
          <button type="button" data-auth-close aria-label="Close"
            style="border:none;background:none;font-size:22px;cursor:pointer;color:#5d7380;">&times;</button>
        </div>
        <div data-auth-tabs style="display:flex;gap:8px;margin:12px 0 4px;">
          <button type="button" class="btn btn-ghost" data-auth-tab="login">Login</button>
          <button type="button" class="btn btn-ghost" data-auth-tab="register">Register</button>
        </div>
        <form id="auth-form"></form>
        <p class="note" data-auth-msg style="display:none;margin-top:12px;"></p>
      </div>`;
    document.body.appendChild(modal);
    modal.addEventListener('click', (e) => {
      if (e.target === modal || e.target.closest('[data-auth-close]')) close();
      const tab = e.target.closest('[data-auth-tab]');
      if (tab) render(tab.dataset.authTab);
    });
    return modal;
  }

  function setMsg(text, kind) {
    const el = document.querySelector('#auth-modal [data-auth-msg]');
    if (!el) return;
    el.style.display = text ? 'block' : 'none';
    el.textContent = text || '';
    el.style.color = kind === 'error' ? '#b3261e' : '#0b6e4f';
  }

  function render(mode) {
    const modal = ensureModal();
    modal.querySelector('#auth-title').textContent = mode === 'register' ? 'Create your WGIH account' : 'Log in to WGIH';
    modal.querySelectorAll('[data-auth-tab]').forEach((b) => {
      b.classList.toggle('btn-green', b.dataset.authTab === mode);
      b.classList.toggle('btn-ghost', b.dataset.authTab !== mode);
    });
    const form = modal.querySelector('#auth-form');
    if (mode === 'register') {
      form.innerHTML = `
        <label>Username</label><input name="username" required autocomplete="username">
        <label>Email</label><input name="email" type="email" required autocomplete="email">
        <label>Password</label><input name="password" type="password" required minlength="8" autocomplete="new-password">
        <button class="btn btn-green" type="submit" style="margin-top:14px;width:100%;">Create account</button>`;
    } else {
      form.innerHTML = `
        <label>Username</label><input name="username" required autocomplete="username">
        <label>Password</label><input name="password" type="password" required autocomplete="current-password">
        <button class="btn btn-green" type="submit" style="margin-top:14px;width:100%;">Log in</button>`;
    }
    setMsg('');
    form.onsubmit = (e) => submit(e, mode);
    const first = form.querySelector('input');
    if (first) setTimeout(() => first.focus(), 30);
  }

  async function submit(e, mode) {
    e.preventDefault();
    const fd = new FormData(e.target);
    const payload = Object.fromEntries(fd.entries());
    const btn = e.target.querySelector('button[type="submit"]');
    btn.disabled = true;
    setMsg(mode === 'register' ? 'Creating account…' : 'Logging in…');
    try {
      if (mode === 'register') {
        await api('POST', '/auth/register', payload);
        setMsg('Account created. You can now log in.');
        render('login');
      } else {
        const r = await api('POST', '/auth/login', payload);
        onLoggedIn(r.user);
        close();
      }
    } catch (err) {
      if (err.message === 'csrf' || err.status === undefined) {
        setMsg('Accounts are not available on this preview. Please use https://wgih.net.', 'error');
      } else {
        setMsg(err.message || 'Something went wrong.', 'error');
      }
    } finally {
      btn.disabled = false;
    }
  }

  function open(mode) {
    ensureModal();
    render(mode || 'login');
    document.getElementById('auth-modal').classList.add('open');
  }
  function close() {
    const modal = document.getElementById('auth-modal');
    if (modal) modal.classList.remove('open');
  }

  // ---- Header state ----
  function onLoggedIn(user) {
    const box = document.querySelector('.auth-buttons');
    if (!box || !user) return;
    const dash = dashboardFor(user.role);
    box.innerHTML = `
      <a href="${dash}" class="login-btn" title="${user.role}">
        <i class="fas fa-user-circle"></i> ${escapeHtml(user.username)}</a>
      <a href="#" class="register-btn" data-auth-logout>Logout</a>`;
  }

  function dashboardFor(role) {
    // Dashboards are later-phase pages; link ahead so the header is meaningful.
    if (role === 'super_admin' || role === 'admin') return 'admin.html';
    if (role === 'country_rep') return 'rep.html';
    return 'account.html';
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  async function refreshHeader() {
    try {
      const r = await fetch(`${API}/auth/me`, { credentials: 'include' });
      if (r.ok) {
        const data = await r.json();
        if (data.user) onLoggedIn(data.user);
      }
    } catch (_) { /* API absent (e.g. Vercel preview) — leave default buttons */ }
  }

  document.addEventListener('click', (e) => {
    const login = e.target.closest('.login-btn');
    const register = e.target.closest('.register-btn');
    const logout = e.target.closest('[data-auth-logout]');
    if (logout) {
      e.preventDefault();
      getCsrf()
        .then((t) => fetch(`${API}/auth/logout`, { method: 'POST', credentials: 'include', headers: { 'x-csrf-token': t } }))
        .finally(() => location.reload());
      return;
    }
    // Only intercept the placeholder header buttons (href="#"), not real links.
    if (login && login.getAttribute('href') === '#') { e.preventDefault(); open('login'); }
    else if (register && register.getAttribute('href') === '#') { e.preventDefault(); open('register'); }
  });

  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });

  document.addEventListener('DOMContentLoaded', refreshHeader);
})();
