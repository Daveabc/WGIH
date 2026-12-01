/* WGIH frontend auth — clicking the header Login/Register opens a small, fully
   self-contained popup (its own injected CSS, so it looks right on every page
   regardless of which stylesheet that page loads). Talks to the API at /api/*.
   If the API is unreachable (e.g. a static-only preview) it shows a clear note
   instead of throwing. */

(function () {
  'use strict';

  const API = '/api';
  let csrfToken = null;

  // ---- Inject popup styles once (no dependency on styles.css / pages.css) ----
  function ensureStyles() {
    if (document.getElementById('wgih-auth-style')) return;
    const css = `
      #wgih-auth-ov{position:fixed;inset:0;background:rgba(6,20,30,.55);display:none;align-items:center;justify-content:center;z-index:99999;padding:18px;}
      #wgih-auth-ov.open{display:flex;}
      #wgih-auth-ov .wa-box{background:#fff;border-radius:14px;box-shadow:0 20px 60px rgba(0,0,0,.3);width:min(380px,100%);padding:22px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;}
      #wgih-auth-ov .wa-head{display:flex;justify-content:space-between;align-items:center;margin-bottom:4px;}
      #wgih-auth-ov h3{margin:0;font-size:19px;color:#0b3b4a;}
      #wgih-auth-ov .wa-x{border:none;background:none;font-size:24px;line-height:1;cursor:pointer;color:#8aa;padding:0 2px;}
      #wgih-auth-ov .wa-tabs{display:flex;gap:8px;margin:14px 0 6px;}
      #wgih-auth-ov .wa-tab{flex:1;border:1px solid #d5e4dc;background:#fff;color:#2c4a44;font-weight:700;font-size:14px;border-radius:9px;padding:9px;cursor:pointer;}
      #wgih-auth-ov .wa-tab.active{background:#0b6e4f;border-color:#0b6e4f;color:#fff;}
      #wgih-auth-ov label{display:block;font-size:12.5px;font-weight:700;color:#16324a;margin:12px 0 4px;}
      #wgih-auth-ov input{width:100%;box-sizing:border-box;border:1px solid #d5e4dc;border-radius:9px;padding:10px 12px;font-size:14px;background:#fbfdfc;}
      #wgih-auth-ov input:focus{outline:none;border-color:#0b6e4f;}
      #wgih-auth-ov .wa-submit{width:100%;margin-top:16px;border:none;background:#0b6e4f;color:#fff;font-weight:700;font-size:15px;border-radius:9px;padding:11px;cursor:pointer;}
      #wgih-auth-ov .wa-submit:hover{background:#054d36;}
      #wgih-auth-ov .wa-submit:disabled{opacity:.6;cursor:default;}
      #wgih-auth-ov .wa-msg{display:none;margin-top:12px;font-size:13px;border-radius:8px;padding:9px 11px;}
      #wgih-auth-ov .wa-msg.show{display:block;}
      #wgih-auth-ov .wa-msg.ok{background:#e3f6ec;color:#11814e;}
      #wgih-auth-ov .wa-msg.err{background:#fde4e1;color:#b3261e;}`;
    const style = document.createElement('style');
    style.id = 'wgih-auth-style';
    style.textContent = css;
    document.head.appendChild(style);
  }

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
      method, headers, credentials: 'include',
      body: body ? JSON.stringify(body) : undefined,
    });
    let data = {};
    try { data = await res.json(); } catch (_) {}
    if (!res.ok) throw Object.assign(new Error(data.message || 'Request failed'), { data, status: res.status });
    return data;
  }

  // ---- Popup construction (built once, reused) ----
  function ensureModal() {
    let ov = document.getElementById('wgih-auth-ov');
    if (ov) return ov;
    ensureStyles();
    ov = document.createElement('div');
    ov.id = 'wgih-auth-ov';
    ov.innerHTML = `
      <div class="wa-box" role="dialog" aria-modal="true" aria-labelledby="wa-title">
        <div class="wa-head"><h3 id="wa-title">Log in</h3><button type="button" class="wa-x" data-auth-close aria-label="Close">&times;</button></div>
        <div class="wa-tabs">
          <button type="button" class="wa-tab" data-auth-tab="login">Login</button>
          <button type="button" class="wa-tab" data-auth-tab="register">Register</button>
        </div>
        <form id="wgih-auth-form"></form>
        <div class="wa-msg" data-auth-msg></div>
      </div>`;
    document.body.appendChild(ov);
    ov.addEventListener('click', (e) => {
      if (e.target === ov || e.target.closest('[data-auth-close]')) return close();
      const tab = e.target.closest('[data-auth-tab]');
      if (tab) render(tab.dataset.authTab);
    });
    return ov;
  }

  function setMsg(text, kind) {
    const el = document.querySelector('#wgih-auth-ov [data-auth-msg]');
    if (!el) return;
    el.className = 'wa-msg' + (text ? ' show ' + (kind === 'error' ? 'err' : 'ok') : '');
    el.textContent = text || '';
  }

  function render(mode) {
    const ov = ensureModal();
    ov.querySelector('#wa-title').textContent = mode === 'register' ? 'Create your account' : 'Log in';
    ov.querySelectorAll('[data-auth-tab]').forEach((b) => b.classList.toggle('active', b.dataset.authTab === mode));
    const form = ov.querySelector('#wgih-auth-form');
    if (mode === 'register') {
      form.innerHTML = `
        <label>Username</label><input name="username" required autocomplete="username">
        <label>Email</label><input name="email" type="email" required autocomplete="email">
        <label>Password</label><input name="password" type="password" required minlength="8" autocomplete="new-password">
        <button class="wa-submit" type="submit">Create account</button>`;
    } else {
      form.innerHTML = `
        <label>Username</label><input name="username" required autocomplete="username">
        <label>Password</label><input name="password" type="password" required autocomplete="current-password">
        <button class="wa-submit" type="submit">Log in</button>`;
    }
    setMsg('');
    form.onsubmit = (e) => submit(e, mode);
    const first = form.querySelector('input');
    if (first) setTimeout(() => first.focus(), 30);
  }

  async function submit(e, mode) {
    e.preventDefault();
    const payload = Object.fromEntries(new FormData(e.target).entries());
    const btn = e.target.querySelector('.wa-submit');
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
        setMsg('Login is unavailable on this preview. Please use https://wgih.net.', 'error');
      } else {
        setMsg(err.message || 'Something went wrong.', 'error');
      }
    } finally {
      btn.disabled = false;
    }
  }

  function open(mode) { ensureModal(); render(mode || 'login'); document.getElementById('wgih-auth-ov').classList.add('open'); }
  function close() { const ov = document.getElementById('wgih-auth-ov'); if (ov) ov.classList.remove('open'); }

  // ---- Header state ----
  function onLoggedIn(user) {
    const box = document.querySelector('.auth-buttons');
    if (!box || !user) return;
    const dash = dashboardFor(user.role);
    box.innerHTML = `
      <a href="${dash}" class="login-btn" title="${user.role}"><i class="fas fa-user-circle"></i> ${escapeHtml(user.username)}</a>
      <a href="#" class="register-btn" data-auth-logout>Logout</a>`;
  }

  function dashboardFor(role) {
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
      if (r.ok) { const data = await r.json(); if (data.user) onLoggedIn(data.user); }
    } catch (_) { /* API absent — leave default buttons */ }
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
    if (login && login.getAttribute('href') === '#') { e.preventDefault(); open('login'); }
    else if (register && register.getAttribute('href') === '#') { e.preventDefault(); open('register'); }
  });

  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
  document.addEventListener('DOMContentLoaded', refreshHeader);
})();
