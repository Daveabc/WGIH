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
      if (tab) return render(tab.dataset.authTab);
      const goto = e.target.closest('[data-auth-goto]');
      if (goto) { e.preventDefault(); render(goto.dataset.authGoto); }
    });
    return ov;
  }

  function setMsg(text, kind) {
    const el = document.querySelector('#wgih-auth-ov [data-auth-msg]');
    if (!el) return;
    el.className = 'wa-msg' + (text ? ' show ' + (kind === 'error' ? 'err' : 'ok') : '');
    el.textContent = text || '';
  }

  const TITLES = { login: 'Log in', register: 'Create your account', forgot: 'Reset your password', reset: 'Enter reset code', change: 'Change password' };

  function render(mode) {
    const ov = ensureModal();
    ov.querySelector('#wa-title').textContent = TITLES[mode] || 'Log in';
    // Tabs only make sense for login/register; hide them elsewhere.
    const tabs = ov.querySelector('.wa-tabs');
    tabs.style.display = (mode === 'login' || mode === 'register') ? 'flex' : 'none';
    ov.querySelectorAll('[data-auth-tab]').forEach((b) => b.classList.toggle('active', b.dataset.authTab === mode));
    const form = ov.querySelector('#wgih-auth-form');

    if (mode === 'register') {
      form.innerHTML = `
        <label>Username</label><input name="username" required autocomplete="username">
        <label>Email <span style="font-weight:400;color:#8aa;">(or use phone below)</span></label>
        <input name="email" type="email" autocomplete="email" placeholder="you@example.com">
        <label>Phone <span style="font-weight:400;color:#8aa;">(optional, e.g. +251…)</span></label>
        <input name="phone" type="tel" autocomplete="tel" placeholder="+251911223344">
        <label>Password</label><input name="password" type="password" required minlength="8" autocomplete="new-password">
        <button class="wa-submit" type="submit">Create account</button>
        <p style="font-size:12px;color:#8aa;margin-top:10px;text-align:center;">Provide an email or a phone number — at least one is required.</p>`;
    } else if (mode === 'forgot') {
      form.innerHTML = `
        <label>Username, email, or phone</label>
        <input name="identifier" required autocomplete="username" placeholder="your account identifier">
        <button class="wa-submit" type="submit">Send reset code</button>
        <p style="font-size:13px;text-align:center;margin-top:12px;"><a href="#" data-auth-goto="login" style="color:#0b6e4f;">Back to login</a></p>`;
    } else if (mode === 'reset') {
      form.innerHTML = `
        <label>Username, email, or phone</label>
        <input name="identifier" required value="${escapeHtml(pendingIdentifier)}" placeholder="your account identifier">
        <label>Reset code</label><input name="code" required inputmode="numeric" placeholder="6-digit code">
        <label>New password</label><input name="newPassword" type="password" required minlength="8" autocomplete="new-password">
        <button class="wa-submit" type="submit">Set new password</button>
        <p style="font-size:13px;text-align:center;margin-top:12px;"><a href="#" data-auth-goto="forgot" style="color:#0b6e4f;">Resend code</a></p>`;
    } else if (mode === 'change') {
      form.innerHTML = `
        <label>Current password</label><input name="currentPassword" type="password" required autocomplete="current-password">
        <label>New password</label><input name="newPassword" type="password" required minlength="8" autocomplete="new-password">
        <button class="wa-submit" type="submit">Update password</button>`;
    } else {
      form.innerHTML = `
        <label>Username</label><input name="username" required autocomplete="username">
        <label>Password</label><input name="password" type="password" required autocomplete="current-password">
        <button class="wa-submit" type="submit">Log in</button>
        <p style="font-size:13px;text-align:center;margin-top:12px;"><a href="#" data-auth-goto="forgot" style="color:#0b6e4f;">Forgot password?</a></p>`;
    }
    setMsg('');
    form.onsubmit = (e) => submit(e, mode);
    const first = form.querySelector('input');
    if (first) setTimeout(() => first.focus(), 30);
  }

  let pendingIdentifier = '';

  async function submit(e, mode) {
    e.preventDefault();
    const payload = Object.fromEntries(new FormData(e.target).entries());
    const btn = e.target.querySelector('.wa-submit');
    btn.disabled = true;
    const busy = { login: 'Logging in…', register: 'Creating account…', forgot: 'Sending…', reset: 'Updating…', change: 'Updating…' };
    setMsg(busy[mode] || 'Working…');
    try {
      if (mode === 'register') {
        await api('POST', '/auth/register', payload);
        setMsg('Account created. You can now log in.');
        render('login');
      } else if (mode === 'forgot') {
        const r = await api('POST', '/auth/forgot-password', payload);
        pendingIdentifier = payload.identifier || '';
        render('reset');
        setMsg(deliveryNote(r.delivery, 'A reset code has been sent if the account exists.'));
      } else if (mode === 'reset') {
        await api('POST', '/auth/reset-password', payload);
        setMsg('Password updated. You can now log in.');
        render('login');
      } else if (mode === 'change') {
        await api('POST', '/auth/change-password', payload);
        setMsg('Password changed successfully.');
        setTimeout(close, 900);
      } else {
        const r = await api('POST', '/auth/login', payload);
        onLoggedIn(r.user);
        close();
      }
    } catch (err) {
      if (err.message === 'csrf' || err.status === undefined) {
        setMsg('This action is unavailable on this preview. Please use https://wgih.net.', 'error');
      } else {
        setMsg(err.message || 'Something went wrong.', 'error');
      }
    } finally {
      btn.disabled = false;
    }
  }

  // Honest note about how a code went out (email / sms / server log when no
  // provider is configured).
  function deliveryNote(via, fallback) {
    if (via === 'email') return 'A reset code has been emailed to you.';
    if (via === 'sms') return 'A reset code has been texted to your phone.';
    if (via === 'log') return 'Delivery is not configured yet — ask the administrator for your reset code.';
    return fallback;
  }

  function open(mode) { ensureModal(); render(mode || 'login'); document.getElementById('wgih-auth-ov').classList.add('open'); }
  function close() { const ov = document.getElementById('wgih-auth-ov'); if (ov) ov.classList.remove('open'); }

  // ---- Header state ----
  function onLoggedIn(user) {
    const box = document.querySelector('.auth-buttons');
    if (!box || !user) return;
    const dash = dashboardFor(user.role);
    // Logged-in header: dashboard link, a Change-password action (available any
    // time, repeatable), and Logout.
    box.innerHTML = `
      <a href="${dash}" class="login-btn" title="${user.role}"><i class="fas fa-user-circle"></i> ${escapeHtml(user.username)}</a>
      <a href="#" class="register-btn" data-auth-change title="Change password"><i class="fas fa-key"></i></a>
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
    const logout = e.target.closest('[data-auth-logout]');
    if (logout) {
      e.preventDefault();
      getCsrf()
        .then((t) => fetch(`${API}/auth/logout`, { method: 'POST', credentials: 'include', headers: { 'x-csrf-token': t } }))
        .finally(() => location.reload());
      return;
    }
    // Change password — available any time while logged in (handle before the
    // generic register-btn branch, since this link shares that class).
    const change = e.target.closest('[data-auth-change]');
    if (change) { e.preventDefault(); open('change'); return; }

    const login = e.target.closest('.login-btn');
    const register = e.target.closest('.register-btn');
    if (login && login.getAttribute('href') === '#') { e.preventDefault(); open('login'); }
    else if (register && register.getAttribute('href') === '#') { e.preventDefault(); open('register'); }
  });

  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
  document.addEventListener('DOMContentLoaded', refreshHeader);
})();
