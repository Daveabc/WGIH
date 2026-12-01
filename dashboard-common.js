/* Shared helpers for the WGIH dashboards (admin.html, rep.html, account.html).
   Exposes window.Dash with API access, an auth guard, and a forced
   password-change flow. No framework. */

(function () {
  'use strict';

  const API = '/api';
  let csrfToken = null;

  async function getCsrf() {
    if (csrfToken) return csrfToken;
    const res = await fetch(`${API}/csrf-token`, { credentials: 'include' });
    csrfToken = (await res.json()).csrfToken;
    return csrfToken;
  }

  async function api(method, path, body) {
    const headers = { 'Content-Type': 'application/json' };
    if (method !== 'GET') headers['x-csrf-token'] = await getCsrf();
    const res = await fetch(`${API}${path}`, {
      method, headers, credentials: 'include',
      body: body ? JSON.stringify(body) : undefined,
    });
    let data = {};
    try { data = await res.json(); } catch (_) {}
    if (!res.ok) throw Object.assign(new Error(data.message || 'Request failed'), { data, status: res.status });
    return data;
  }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function statusBadge(s) {
    const v = s || 'approved';
    return `<span class="badge-status ${esc(v)}">${esc(v)}</span>`;
  }

  function toast(el, text, kind) {
    if (!el) return;
    el.textContent = text;
    el.className = `dash-msg show ${kind === 'err' ? 'err' : 'ok'}`;
    setTimeout(() => { el.className = 'dash-msg'; }, 4000);
  }

  /**
   * Guard a dashboard page. Verifies the session and role, else redirects to the
   * homepage. If the user still owes a password change, forces it inline before
   * the dashboard is shown. Returns the user object.
   */
  async function guard(allowedRoles) {
    let user;
    try {
      const me = await fetch(`${API}/auth/me`, { credentials: 'include' });
      if (!me.ok) throw new Error('unauth');
      user = (await me.json()).user;
    } catch (_) {
      location.href = 'index.html';
      return null;
    }
    if (!allowedRoles.includes(user.role)) {
      document.body.innerHTML = '<div class="gate"><h1>Access denied</h1><p>Your account role does not have access to this dashboard.</p><a class="dbtn dbtn-green" href="index.html">Return to site</a></div>';
      throw new Error('forbidden-role');
    }
    if (user.mustChangePassword) {
      await forcePasswordChange(user);
    }
    return user;
  }

  /** Blocking inline password-change gate for temp-password accounts. */
  function forcePasswordChange(user) {
    return new Promise((resolve) => {
      const overlay = document.createElement('div');
      overlay.className = 'dash-modal open';
      overlay.innerHTML = `
        <div class="sheet">
          <h3><i class="fas fa-key"></i> Set a new password</h3>
          <p style="color:#5a726c;font-size:13px;">For security, you must change your temporary password before using the dashboard.</p>
          <div class="dash-msg" data-msg></div>
          <form class="dash-form" data-pwform>
            <label>Current (temporary) password</label>
            <input type="password" name="currentPassword" required autocomplete="current-password">
            <label>New password (min 8 characters)</label>
            <input type="password" name="newPassword" required minlength="8" autocomplete="new-password">
            <button class="dbtn dbtn-green" type="submit" style="margin-top:14px;width:100%;">Update password</button>
          </form>
        </div>`;
      document.body.appendChild(overlay);
      const form = overlay.querySelector('[data-pwform]');
      const msg = overlay.querySelector('[data-msg]');
      form.onsubmit = async (e) => {
        e.preventDefault();
        const fd = Object.fromEntries(new FormData(form).entries());
        try {
          await api('POST', '/auth/change-password', fd);
          user.mustChangePassword = false;
          overlay.remove();
          resolve();
        } catch (err) {
          toast(msg, err.message || 'Could not update password.', 'err');
        }
      };
    });
  }

  async function logout() {
    try {
      const t = await getCsrf();
      await fetch(`${API}/auth/logout`, { method: 'POST', credentials: 'include', headers: { 'x-csrf-token': t } });
    } finally {
      location.href = 'index.html';
    }
  }

  // Simple sidebar/view switching: buttons[data-view] toggle .view sections.
  function initNav() {
    document.querySelectorAll('.dash-side [data-view]').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.dash-side [data-view]').forEach((b) => b.classList.toggle('active', b === btn));
        document.querySelectorAll('.view').forEach((v) => v.classList.toggle('active', v.dataset.viewPanel === btn.dataset.view));
        if (typeof window.onDashView === 'function') window.onDashView(btn.dataset.view);
      });
    });
  }

  window.Dash = { api, esc, statusBadge, toast, guard, logout, initNav };
})();
