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

/** Fetch with error handling */
async function apiCall(method, endpoint, body = null) {
  const opts = { method, headers: { 'Content-Type': 'application/json' } };
  if (body) opts.body = JSON.stringify(body);
  const r = await fetch(`${API}${endpoint}`, opts);
  if (!r.ok) {
    const err = await r.json().catch(() => ({ message: r.statusText }));
    throw new Error(err.message || `API error: ${r.status}`);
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
    const value = item[field.name] || '';
    html += `<div class="form-group">`;
    html += `<label>${field.label}`;

    if (field.type === 'textarea') {
      html += `<textarea name="${field.name}" ${field.required ? 'required' : ''}>${value}</textarea>`;
    } else if (field.type === 'checkbox') {
      html += `<input type="checkbox" name="${field.name}" ${value ? 'checked' : ''}>`;
    } else if (field.type === 'select') {
      html += `<select name="${field.name}">`;
      for (const opt of field.options) {
        html += `<option value="${opt.value}" ${value === opt.value ? 'selected' : ''}>${opt.label}</option>`;
      }
      html += `</select>`;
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
  const common = [
    { name: 'title', label: 'Title', required: true }
  ];

  const fields = {
    companies: [
      { name: 'name', label: 'Company Name', required: true },
      { name: 'description', label: 'Description', type: 'textarea' },
      { name: 'country_id', label: 'Country' },
      { name: 'image', label: 'Image URL' },
      { name: 'published', label: 'Published', type: 'checkbox' }
    ],
    investors: [
      { name: 'name', label: 'Investor Name', required: true },
      { name: 'focus', label: 'Focus / Sectors', type: 'textarea' },
      { name: 'country_id', label: 'Country' },
      { name: 'image', label: 'Image URL' },
      { name: 'published', label: 'Published', type: 'checkbox' }
    ],
    programs: [
      { name: 'title', label: 'Program Title', required: true },
      { name: 'level', label: 'Level' },
      { name: 'mode', label: 'Mode (Online/In-person)' },
      { name: 'start_date', label: 'Start Date', type: 'date' },
      { name: 'description', label: 'Description', type: 'textarea' },
      { name: 'published', label: 'Published', type: 'checkbox' }
    ],
    events: [
      { name: 'title', label: 'Event Title', required: true },
      { name: 'date', label: 'Date', type: 'date' },
      { name: 'location', label: 'Location' },
      { name: 'description', label: 'Description', type: 'textarea' },
      { name: 'image', label: 'Image URL' },
      { name: 'published', label: 'Published', type: 'checkbox' }
    ],
    articles: [
      { name: 'title', label: 'Title', required: true },
      { name: 'body', label: 'Content', type: 'textarea' },
      { name: 'category', label: 'Category' },
      { name: 'image', label: 'Featured Image URL' },
      { name: 'published', label: 'Published', type: 'checkbox' }
    ],
    announcements: [
      { name: 'title', label: 'Title', required: true },
      { name: 'message', label: 'Message', type: 'textarea' },
      { name: 'published', label: 'Published', type: 'checkbox' }
    ],
    solutions: [
      { name: 'id', label: 'ID', required: true },
      { name: 'title', label: 'Title', required: true },
      { name: 'sector', label: 'Sector' },
      { name: 'image', label: 'Image URL' },
      { name: 'published', label: 'Published', type: 'checkbox' }
    ],
    universities: [
      { name: 'id', label: 'ID', required: true },
      { name: 'name', label: 'Name', required: true },
      { name: 'level', label: 'Level' },
      { name: 'image', label: 'Image URL' },
      { name: 'published', label: 'Published', type: 'checkbox' }
    ],
    ventures: [
      { name: 'id', label: 'ID', required: true },
      { name: 'title', label: 'Title', required: true },
      { name: 'category', label: 'Category' },
      { name: 'image', label: 'Image URL' },
      { name: 'published', label: 'Published', type: 'checkbox' }
    ],
    hero_slides: [
      { name: 'image', label: 'Image URL', required: true },
      { name: 'heading', label: 'Heading' },
      { name: 'subheading', label: 'Subheading' },
      { name: 'primary_label', label: 'Button Label' },
      { name: 'primary_href', label: 'Button URL' },
      { name: 'published', label: 'Published', type: 'checkbox' }
    ]
  };

  return fields[type] || common;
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
