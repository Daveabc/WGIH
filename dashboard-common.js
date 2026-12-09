/**
 * Dashboard Common Utilities — shared by admin.js and admin-extras.js
 */

'use strict';

const API = '/api';

/** Format date to YYYY-MM-DD for input fields */
function formatDate(date) {
  if (!date) return '';
  if (typeof date === 'string') date = new Date(date);
  return date.toISOString().split('T')[0];
}

/** Fetch with error handling. Sends the session cookie and, for writes, the CSRF token. */
let _csrfToken = null;
async function apiCall(method, endpoint, body = null) {
  const headers = { 'Content-Type': 'application/json' };
  if (method !== 'GET') {
    if (!_csrfToken) _csrfToken = (await (await fetch(`${API}/csrf-token`, { credentials: 'include' })).json()).csrfToken;
    headers['x-csrf-token'] = _csrfToken;
  }
  const opts = { method, headers, credentials: 'include' };
  if (body) opts.body = JSON.stringify(body);
  const r = await fetch(`${API}${endpoint}`, opts);
  if (!r.ok) {
    const err = await r.json().catch(() => ({ message: r.statusText }));
    throw Object.assign(new Error(err.message || `API error: ${r.status}`), { status: r.status, data: err });
  }
  return r.json().catch(() => ({}));
}

/** Show modal with HTML content */
function showModal(html) {
  const modal = document.querySelector('[data-modal]');
  if (!modal) {
    console.error('Modal element not found');
    return null;
  }

  const body = modal.querySelector('[data-modal-body]');
  body.innerHTML = html;
  modal.classList.add('open');

  // Close on background click or close button
  const closeHandler = (e) => {
    if (e.target === modal || e.target.closest('[data-close]')) {
      modal.classList.remove('open');
      modal.removeEventListener('click', closeHandler);
    }
  };
  modal.addEventListener('click', closeHandler);

  return body;
}

/** Show notification message */
function showMessage(msg, isError = false) {
  const el = document.querySelector('[data-msg]');
  if (el) {
    el.textContent = msg;
    el.className = isError ? 'dash-msg error' : 'dash-msg success';
    setTimeout(() => el.textContent = '', 4000);
  }
}

/** Build a form for a content item */
function buildFormHTML(type, item = {}) {
  const fields = getFieldsForType(type);
  let html = '<form class="dash-form">';

  for (const field of fields) {
    // Handle special JSON fields
    let value = item[field.name];
    if (typeof value === 'object' && value !== null) {
      value = JSON.stringify(value);
    } else if (value === undefined || value === null) {
      value = field.value || '';
    }

    html += `<div class="form-group">`;
    html += `<label>${field.label}`;

    if (field.help) {
      html += `<small class="help-text" style="display:block;font-size:0.85em;color:#666;margin-top:2px;">${field.help}</small>`;
    }

    if (field.type === 'textarea') {
      html += `<textarea name="${field.name}" ${field.required ? 'required' : ''} style="min-height:120px;">${value}</textarea>`;
    } else if (field.type === 'checkbox') {
      html += `<input type="checkbox" name="${field.name}" value="1" ${value ? 'checked' : ''}>`;
    } else if (field.type === 'select') {
      html += `<select name="${field.name}" ${field.required ? 'required' : ''}>`;
      html += `<option value="">-- Select --</option>`;
      if (field.options) {
        for (const opt of field.options) {
          html += `<option value="${opt.value}" ${value === opt.value ? 'selected' : ''}>${opt.label}</option>`;
        }
      }
      html += `</select>`;
    } else if (field.type === 'number') {
      html += `<input type="number" name="${field.name}" value="${value}" ${field.required ? 'required' : ''}>`;
    } else if (field.type === 'email') {
      html += `<input type="email" name="${field.name}" value="${value}" ${field.required ? 'required' : ''}>`;
    } else if (field.type === 'tel') {
      html += `<input type="tel" name="${field.name}" value="${value}" ${field.required ? 'required' : ''}>`;
    } else {
      html += `<input type="${field.type || 'text'}" name="${field.name}" value="${value}" ${field.required ? 'required' : ''}>`;
    }

    html += `</label></div>`;
  }

  html += `<div class="form-actions">`;
  html += `<button class="dbtn dbtn-green" type="submit">Save</button>`;
  html += `<button class="dbtn dbtn-ghost" type="button" data-close>Cancel</button>`;
  html += `</div></form>`;

  return html;
}

/** Get form fields definition for each content type */
function getFieldsForType(type) {
  const fields = {
    hero_slides: [
      { name: 'image', label: 'Image URL', type: 'text', required: true, help: 'URL to hero slide image' },
      { name: 'heading', label: 'Main Heading', type: 'text', help: 'Large text at top of slide' },
      { name: 'subheading', label: 'Subheading', type: 'text', help: 'Secondary text under heading' },
      { name: 'primary_label', label: 'Primary Button Label', type: 'text', help: 'Text on main CTA button' },
      { name: 'primary_href', label: 'Primary Button URL', type: 'text', help: 'Link for main CTA button' },
      { name: 'secondary_label', label: 'Secondary Button Label', type: 'text', help: 'Text on secondary button (optional)' },
      { name: 'secondary_href', label: 'Secondary Button URL', type: 'text', help: 'Link for secondary button (optional)' },
      { name: 'display_order', label: 'Display Order', type: 'number', value: 1 },
      { name: 'published', label: 'Published', type: 'checkbox' }
    ],
    solutions: [
      { name: 'id', label: 'ID', type: 'text', required: true, help: 'Unique identifier (e.g., satellite, surveying)' },
      { name: 'title', label: 'Title', type: 'text', required: true, help: 'Solution name' },
      { name: 'group_key', label: 'Group', type: 'select', options: [
        { value: 'service', label: 'Service' },
        { value: 'solution', label: 'Solution' }
      ], help: 'Category grouping' },
      { name: 'sector', label: 'Sector', type: 'text', help: 'Industry/sector (e.g., Earth observation)' },
      { name: 'image', label: 'Image URL', type: 'text', help: 'Solution banner image' },
      { name: 'icon', label: 'Icon Class', type: 'text', help: 'Font Awesome icon (e.g., fa-satellite)' },
      { name: 'tagline', label: 'Tagline', type: 'text', help: 'Short catchphrase' },
      { name: 'problem', label: 'Problem Statement', type: 'textarea', help: 'What problem does this solve?' },
      { name: 'workflow', label: 'Workflow Steps (JSON array)', type: 'textarea', help: 'JSON array of workflow steps' },
      { name: 'data', label: 'Data Types (JSON array)', type: 'textarea', help: 'JSON array of data types used' },
      { name: 'software', label: 'Software (JSON array)', type: 'textarea', help: 'JSON array of software tools' },
      { name: 'hardware', label: 'Hardware (JSON array)', type: 'textarea', help: 'JSON array of hardware components' },
      { name: 'outputs', label: 'Outputs (JSON array)', type: 'textarea', help: 'JSON array of output types' },
      { name: 'benefits', label: 'Benefits (JSON array)', type: 'textarea', help: 'JSON array of key benefits' },
      { name: 'implementation', label: 'Implementation', type: 'textarea', help: 'Implementation notes or guidance' },
      { name: 'display_order', label: 'Display Order', type: 'number', value: 1 },
      { name: 'published', label: 'Published', type: 'checkbox' },
      { name: 'approval_status', label: 'Approval Status', type: 'select', options: [
        { value: 'approved', label: 'Approved' },
        { value: 'pending', label: 'Pending' },
        { value: 'rejected', label: 'Rejected' }
      ]}
    ],
    companies: [
      { name: 'id', label: 'ID', type: 'text', required: true, help: 'Unique identifier' },
      { name: 'name', label: 'Company Name', type: 'text', required: true },
      { name: 'line', label: 'Product Line', type: 'text', help: 'Main products/services' },
      { name: 'category', label: 'Category', type: 'text', help: 'Industry category' },
      { name: 'category_id', label: 'Category ID', type: 'text' },
      { name: 'country', label: 'Country', type: 'text' },
      { name: 'iso', label: 'ISO Code', type: 'text', help: '2-letter country code' },
      { name: 'flag', label: 'Flag Emoji', type: 'text', help: 'Country flag emoji' },
      { name: 'image', label: 'Company Image URL', type: 'text' },
      { name: 'intro', label: 'Introduction', type: 'textarea' },
      { name: 'capacity', label: 'Production Capacity', type: 'textarea' },
      { name: 'contact_person', label: 'Contact Person', type: 'text' },
      { name: 'contact_phone', label: 'Phone', type: 'tel' },
      { name: 'contact_email', label: 'Email', type: 'email' },
      { name: 'contact_wechat', label: 'WeChat ID', type: 'text' },
      { name: 'contact_address', label: 'Address', type: 'textarea' },
      { name: 'price', label: 'Price/Reference', type: 'text' },
      { name: 'display_order', label: 'Display Order', type: 'number', value: 1 },
      { name: 'published', label: 'Published', type: 'checkbox' },
      { name: 'approval_status', label: 'Approval Status', type: 'select', options: [
        { value: 'approved', label: 'Approved' },
        { value: 'pending', label: 'Pending' },
        { value: 'rejected', label: 'Rejected' }
      ]}
    ],
    investors: [
      { name: 'id', label: 'ID', type: 'text', required: true },
      { name: 'name', label: 'Investor Name', type: 'text', required: true },
      { name: 'headline', label: 'Headline', type: 'text', help: 'Investment focus summary' },
      { name: 'country', label: 'Country', type: 'text' },
      { name: 'photo', label: 'Photo URL', type: 'text' },
      { name: 'background', label: 'Background', type: 'textarea' },
      { name: 'budget_range', label: 'Budget Range', type: 'text', help: 'e.g., US$5M–20M' },
      { name: 'display_order', label: 'Display Order', type: 'number', value: 1 },
      { name: 'published', label: 'Published', type: 'checkbox' },
      { name: 'approval_status', label: 'Approval Status', type: 'select', options: [
        { value: 'approved', label: 'Approved' },
        { value: 'pending', label: 'Pending' },
        { value: 'rejected', label: 'Rejected' }
      ]}
    ],
    events: [
      { name: 'id', label: 'ID', type: 'text', required: true },
      { name: 'title', label: 'Event Title', type: 'text', required: true },
      { name: 'date', label: 'Date/Dates', type: 'text', help: 'e.g., Dec 15–18, 2025' },
      { name: 'where_text', label: 'Location', type: 'text' },
      { name: 'status', label: 'Status', type: 'select', options: [
        { value: 'Upcoming', label: 'Upcoming' },
        { value: 'Past', label: 'Past' },
        { value: 'Live', label: 'Live' }
      ]},
      { name: 'image', label: 'Event Image URL', type: 'text' },
      { name: 'summary', label: 'Summary', type: 'textarea' },
      { name: 'display_order', label: 'Display Order', type: 'number', value: 1 },
      { name: 'published', label: 'Published', type: 'checkbox' },
      { name: 'approval_status', label: 'Approval Status', type: 'select', options: [
        { value: 'approved', label: 'Approved' },
        { value: 'pending', label: 'Pending' },
        { value: 'rejected', label: 'Rejected' }
      ]}
    ],
    articles: [
      { name: 'id', label: 'ID', type: 'text', required: true },
      { name: 'title', label: 'Article Title', type: 'text', required: true },
      { name: 'cat', label: 'Category', type: 'text', help: 'e.g., International Cooperation' },
      { name: 'date', label: 'Publication Date', type: 'text', help: 'e.g., Nov 12, 2025' },
      { name: 'image', label: 'Featured Image URL', type: 'text' },
      { name: 'body', label: 'Article Content (JSON array)', type: 'textarea', help: 'JSON array of paragraph strings' },
      { name: 'display_order', label: 'Display Order', type: 'number', value: 1 },
      { name: 'published', label: 'Published', type: 'checkbox' }
    ],
    announcements: [
      { name: 'title', label: 'Title', type: 'text', required: true },
      { name: 'message', label: 'Message', type: 'textarea' },
      { name: 'display_order', label: 'Display Order', type: 'number', value: 1 },
      { name: 'published', label: 'Published', type: 'checkbox' },
      { name: 'approval_status', label: 'Approval Status', type: 'select', options: [
        { value: 'approved', label: 'Approved' },
        { value: 'pending', label: 'Pending' },
        { value: 'rejected', label: 'Rejected' }
      ]}
    ],
    countries: [
      { name: 'id', label: 'ID', type: 'text', required: true },
      { name: 'name', label: 'Country Name', type: 'text', required: true },
      { name: 'iso', label: 'ISO Code', type: 'text', help: '2-letter code' },
      { name: 'flag', label: 'Flag Emoji', type: 'text' },
      { name: 'city', label: 'City/Office Location', type: 'text' },
      { name: 'hero', label: 'Hero Image URL', type: 'text' },
      { name: 'intro', label: 'Introduction', type: 'textarea' },
      { name: 'blurb', label: 'Short Blurb', type: 'text' },
      { name: 'phone', label: 'Phone', type: 'tel' },
      { name: 'email', label: 'Email', type: 'email' },
      { name: 'display_order', label: 'Display Order', type: 'number', value: 1 },
      { name: 'published', label: 'Published', type: 'checkbox' },
      { name: 'status', label: 'Status', type: 'select', options: [
        { value: 'active', label: 'Active' },
        { value: 'inactive', label: 'Inactive' }
      ]}
    ],
    programs: [
      { name: 'id', label: 'ID', type: 'text', required: true },
      { name: 'title', label: 'Program Title', type: 'text', required: true },
      { name: 'summary', label: 'Summary', type: 'textarea' },
      { name: 'organizer', label: 'Organizer', type: 'text', help: 'Institution/organization name' },
      { name: 'dates', label: 'Dates', type: 'text', help: 'e.g., Sep 2026 – Aug 2027' },
      { name: 'country', label: 'Country', type: 'text' },
      { name: 'mode', label: 'Mode', type: 'select', options: [
        { value: 'On campus', label: 'On campus' },
        { value: 'Online', label: 'Online' },
        { value: 'Hybrid', label: 'Hybrid' }
      ]},
      { name: 'funding', label: 'Funding', type: 'select', options: [
        { value: 'Fully Funded', label: 'Fully Funded' },
        { value: 'Partially Funded', label: 'Partially Funded' },
        { value: 'Unfunded', label: 'Unfunded' }
      ]},
      { name: 'image', label: 'Program Image URL', type: 'text' },
      { name: 'display_order', label: 'Display Order', type: 'number', value: 1 },
      { name: 'published', label: 'Published', type: 'checkbox' },
      { name: 'approval_status', label: 'Approval Status', type: 'select', options: [
        { value: 'approved', label: 'Approved' },
        { value: 'pending', label: 'Pending' },
        { value: 'rejected', label: 'Rejected' }
      ]}
    ],
    universities: [
      { name: 'id', label: 'ID', type: 'text', required: true },
      { name: 'name', label: 'University Name', type: 'text', required: true },
      { name: 'country', label: 'Country', type: 'text' },
      { name: 'level', label: 'Level', type: 'text', help: "e.g., Bachelor's and Master's" },
      { name: 'image', label: 'Logo/Image URL', type: 'text' },
      { name: 'intro', label: 'Introduction', type: 'textarea' },
      { name: 'display_order', label: 'Display Order', type: 'number', value: 1 },
      { name: 'published', label: 'Published', type: 'checkbox' }
    ],
    opportunities: [
      { name: 'title', label: 'Opportunity Title', type: 'text', required: true },
      { name: 'role', label: 'Role', type: 'text', help: 'e.g., Country distributor' },
      { name: 'where_text', label: 'Location', type: 'text' },
      { name: 'need', label: 'Requirements', type: 'textarea' },
      { name: 'display_order', label: 'Display Order', type: 'number', value: 1 },
      { name: 'published', label: 'Published', type: 'checkbox' }
    ],
    ventures: [
      { name: 'id', label: 'ID', type: 'text', required: true },
      { name: 'title', label: 'Venture Title', type: 'text', required: true },
      { name: 'description', label: 'Description', type: 'textarea' },
      { name: 'category', label: 'Category', type: 'text', help: 'e.g., Renewable energy' },
      { name: 'status', label: 'Status', type: 'text', help: 'e.g., Concept, Early discussion' },
      { name: 'image', label: 'Image URL', type: 'text' },
      { name: 'display_order', label: 'Display Order', type: 'number', value: 1 },
      { name: 'published', label: 'Published', type: 'checkbox' },
      { name: 'approval_status', label: 'Approval Status', type: 'select', options: [
        { value: 'approved', label: 'Approved' },
        { value: 'pending', label: 'Pending' },
        { value: 'rejected', label: 'Rejected' }
      ]}
    ],
    partners: [
      { name: 'name', label: 'Partner Name', type: 'text', required: true },
      { name: 'logo', label: 'Logo URL', type: 'text' },
      { name: 'category', label: 'Category', type: 'text', help: 'e.g., Space Agency, Technology' },
      { name: 'display_order', label: 'Display Order', type: 'number', value: 1 },
      { name: 'published', label: 'Published', type: 'checkbox' }
    ],
    galleries: [
      { name: 'title', label: 'Title', type: 'text' },
      { name: 'image', label: 'Image URL', type: 'text', required: true },
      { name: 'caption', label: 'Caption', type: 'text' },
      { name: 'display_order', label: 'Display Order', type: 'number', value: 1 },
      { name: 'published', label: 'Published', type: 'checkbox' }
    ]
  };

  return fields[type] || [];
}

/** Render a list of items */
function renderItemList(items, type, onEdit, onDelete) {
  if (!items || items.length === 0) {
    return '<p class="empty">No items</p>';
  }

  return items.map((item, idx) => `
    <div class="item-row">
      <div class="item-info">
        ${item.image ? `<img src="${item.image}" class="item-thumb" alt="">` : ''}
        <div>
          <h4>${item.title || item.name || item.id || `Item ${idx + 1}`}</h4>
          ${item.approval_status ? `<small>Status: ${item.approval_status}</small>` : ''}
        </div>
      </div>
      <div class="item-actions">
        <button class="dbtn dbtn-sm" onclick="${onEdit}(${item.id})">Edit</button>
        <button class="dbtn dbtn-sm dbtn-red" onclick="${onDelete}(${item.id})">Delete</button>
      </div>
    </div>
  `).join('');
}


/* ---- window.Dash: shared helpers used by rep.js and account.js (restored; the admin helpers above are unchanged) ---- */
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
