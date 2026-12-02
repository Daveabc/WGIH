/**
 * Admin Dashboard — CRUD for all 14 content types
 * Handles: companies, investors, programs, events, articles, announcements,
 * opportunities, partners, solutions, universities, ventures, galleries, hero_slides
 */

'use strict';

let currentUser = null;

async function init() {
  const r = await fetch(`${API}/users/me`);
  if (!r.ok) return location.href = 'login.html';
  currentUser = await r.json();
  document.querySelector('[data-who]').textContent = `${currentUser.full_name || currentUser.username} (${currentUser.role?.name || 'admin'})`;

  renderOverview();
  setupViewSwitcher();
  setupContentForms();
  setupLogout();
}

// --- Overview Dashboard ---
async function renderOverview() {
  try {
    const stats = await apiCall('GET', '/dashboard/stats');
    const html = `
      <div class="stat-box"><h3>${stats.totalUsers || 0}</h3><p>Users</p></div>
      <div class="stat-box"><h3>${stats.totalCompanies || 0}</h3><p>Companies</p></div>
      <div class="stat-box"><h3>${stats.totalEvents || 0}</h3><p>Events</p></div>
      <div class="stat-box"><h3>${stats.pendingApprovals || 0}</h3><p>Pending</p></div>
    `;
    const container = document.querySelector('[data-stats]');
    if (container) container.innerHTML = html;
  } catch (e) {
    console.error('[dashboard] stats error:', e);
  }
}

// --- View Switcher ---
function setupViewSwitcher() {
  document.querySelectorAll('[data-view]').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('[data-view]').forEach(b => b.classList.remove('active'));
      document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
      btn.classList.add('active');

      const panelName = btn.dataset.view;
      const panel = document.querySelector(`[data-view-panel="${panelName}"]`);
      if (panel) panel.classList.add('active');

      // Load data based on view
      if (panelName === 'overview') renderOverview();
      else if (panelName === 'users') loadUsers();
      else if (panelName === 'countries') loadCountries();
      else if (panelName === 'approvals') loadApprovals();
      else if (panelName === 'homepage') renderHomepageManager();
      else loadContentList(panelName);
    });
  });
}

// --- User Management ---
async function loadUsers() {
  try {
    const data = await apiCall('GET', '/users');
    const users = data.items || [];
    const html = users.map(u => `
      <div class="item-row">
        <div class="item-info">
          <h4>${u.username}</h4>
          <small>${u.role?.name || ''} • ${u.email || ''}</small>
        </div>
        <div class="item-actions">
          <button class="dbtn dbtn-sm" onclick="editUser(${u.id})">Edit</button>
          <button class="dbtn dbtn-sm dbtn-red" onclick="deleteUser(${u.id})">Remove</button>
        </div>
      </div>
    `).join('');

    const container = document.querySelector('[data-users]');
    if (container) container.innerHTML = html || '<p class="empty">No users</p>';
  } catch (e) {
    console.error('[users] load error:', e);
  }
}

async function editUser(userId) {
  try {
    const data = await apiCall('GET', `/users/${userId}`);
    const user = data.items?.[0] || data;
    const roles = await apiCall('GET', '/dashboard/roles').then(d => d.items || []);

    const modal = showModal(`
      <h2>Edit User</h2>
      <form id="user-form">
        <div class="form-group">
          <label>Username <input required name="username" value="${user.username}"></label>
        </div>
        <div class="form-group">
          <label>Full Name <input name="full_name" value="${user.full_name || ''}"></label>
        </div>
        <div class="form-group">
          <label>Email <input type="email" name="email" value="${user.email || ''}"></label>
        </div>
        <div class="form-group">
          <label>Phone <input name="phone" value="${user.phone || ''}"></label>
        </div>
        <div class="form-group">
          <label>Role
            <select name="role_id">
              ${roles.map(r => `<option value="${r.id}" ${r.id === user.role_id ? 'selected' : ''}>${r.name}</option>`).join('')}
            </select>
          </label>
        </div>
        <div class="form-actions">
          <button class="dbtn dbtn-green" type="submit">Save</button>
          <button class="dbtn dbtn-ghost" type="button" data-close>Cancel</button>
        </div>
      </form>
    `);

    modal.querySelector('#user-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const formData = new FormData(e.target);
        await apiCall('PUT', `/users/${userId}`, Object.fromEntries(formData));
        showMessage('User saved');
        loadUsers();
        document.querySelector('[data-modal]').classList.remove('open');
      } catch (e) {
        showMessage('Error saving user', true);
      }
    });
  } catch (e) {
    showMessage('Error loading user', true);
  }
}

async function deleteUser(userId) {
  if (!confirm('Remove this user?')) return;
  try {
    await apiCall('DELETE', `/users/${userId}`);
    showMessage('User removed');
    loadUsers();
  } catch (e) {
    showMessage('Error removing user', true);
  }
}

// --- Countries ---
async function loadCountries() {
  try {
    const data = await apiCall('GET', '/public/countries');
    const countries = data.items || [];
    const html = countries.map(c => `
      <div class="item-row">
        <div class="item-info">
          <h4>${c.name}</h4>
          <small>ID: ${c.id}</small>
        </div>
      </div>
    `).join('');

    const container = document.querySelector('[data-countries]');
    if (container) container.innerHTML = html || '<p class="empty">No countries</p>';
  } catch (e) {
    console.error('[countries] load error:', e);
  }
}

// --- Generic Content CRUD ---
async function loadContentList(type) {
  try {
    const data = await apiCall('GET', `/content?type=${type}&limit=100`);
    const items = data.items || [];
    const container = document.querySelector(`[data-list="${type}"]`);
    if (!container) return;

    const html = renderItemList(items, type,
      (id) => openContentForm(type, id),
      (id) => deleteContent(type, id)
    );
    container.innerHTML = html;
  } catch (e) {
    console.error(`[${type}] load error:`, e);
  }
}

async function openContentForm(type, itemId = null) {
  try {
    let item = {};
    if (itemId) {
      const data = await apiCall('GET', `/content/${itemId}?type=${type}`);
      item = data.items?.[0] || data;
    }

    const formHTML = buildFormHTML(type, item);
    const modal = showModal(`
      <h2>${itemId ? `Edit ${type}` : `Add ${type}`}</h2>
      ${formHTML}
    `);

    modal.querySelector('form').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const formData = new FormData(e.target);
        const payload = Object.fromEntries(formData);

        // Convert checkbox to boolean
        payload.published = payload.published ? 1 : 0;

        const url = itemId ? `/content/${itemId}?type=${type}` : `/content?type=${type}`;
        const method = itemId ? 'PUT' : 'POST';

        await apiCall(method, url, payload);
        showMessage(`${type} saved`);
        loadContentList(type);
        document.querySelector('[data-modal]').classList.remove('open');
      } catch (e) {
        showMessage('Error saving', true);
      }
    });
  } catch (e) {
    showMessage('Error loading form', true);
  }
}

async function deleteContent(type, id) {
  if (!confirm('Delete this item?')) return;
  try {
    await apiCall('DELETE', `/content/${id}?type=${type}`);
    showMessage('Deleted');
    loadContentList(type);
  } catch (e) {
    showMessage('Error deleting', true);
  }
}

// --- Setup Content Buttons ---
function setupContentForms() {
  const types = ['companies', 'investors', 'programs', 'events', 'articles', 'announcements',
                 'opportunities', 'partners', 'solutions', 'universities', 'ventures', 'galleries', 'hero_slides'];

  types.forEach(type => {
    const btn = document.querySelector(`[data-new="${type}"]`);
    if (btn) btn.addEventListener('click', () => openContentForm(type));
  });

  const newUserBtn = document.querySelector('[data-new-user]');
  if (newUserBtn) newUserBtn.addEventListener('click', editUser);
}

// --- Logout ---
function setupLogout() {
  const logoutBtn = document.querySelector('[data-logout]');
  if (logoutBtn) {
    logoutBtn.addEventListener('click', (e) => {
      e.preventDefault();
      fetch(`${API}/auth/logout`, { method: 'POST' }).then(() => location.href = 'login.html');
    });
  }
}

// Initialize
document.addEventListener('DOMContentLoaded', init);

