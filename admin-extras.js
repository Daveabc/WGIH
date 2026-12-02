/**
 * Admin Extras — Approvals workflow, homepage section management, analytics dashboard
 */

'use strict';

/** Load and display pending approvals */
async function loadApprovals() {
  try {
    const data = await apiCall('GET', '/content?filter=pending');
    const items = data.items || [];

    const html = items.length ? items.map(item => `
      <div class="approval-card">
        <div class="approval-header">
          <h4>${item.title || item.name}</h4>
          <span class="badge">${item.type || 'unknown'}</span>
        </div>
        <p class="approval-info">
          Submitted by: <strong>${item.submitted_by || 'Unknown'}</strong><br>
          Date: <small>${new Date(item.created_at).toLocaleDateString()}</small>
        </p>
        <div class="approval-actions">
          <button class="dbtn dbtn-green" onclick="approveContent('${item.id}', '${item.type}')">
            <i class="fas fa-check"></i> Approve
          </button>
          <button class="dbtn dbtn-red" onclick="rejectContent('${item.id}', '${item.type}')">
            <i class="fas fa-times"></i> Reject
          </button>
          <button class="dbtn dbtn-sm" onclick="viewApprovalDetail('${item.id}', '${item.type}')">
            View
          </button>
        </div>
      </div>
    `).join('') : '<p class="empty">No pending approvals</p>';

    const container = document.querySelector('[data-approvals]');
    if (container) container.innerHTML = html;
  } catch (e) {
    console.error('[approvals] load error:', e);
    showMessage('Error loading approvals', true);
  }
}

/** Approve a pending content item */
async function approveContent(id, type) {
  try {
    await apiCall('PUT', `/content/${id}?type=${type}`, { approval_status: 'approved' });
    showMessage('Content approved');
    loadApprovals();
  } catch (e) {
    showMessage('Error approving content', true);
  }
}

/** Reject a pending content item */
async function rejectContent(id, type) {
  const reason = prompt('Reason for rejection:');
  if (!reason) return;

  try {
    await apiCall('PUT', `/content/${id}?type=${type}`, {
      approval_status: 'rejected',
      rejection_reason: reason
    });
    showMessage('Content rejected');
    loadApprovals();
  } catch (e) {
    showMessage('Error rejecting content', true);
  }
}

/** View approval detail in modal */
async function viewApprovalDetail(id, type) {
  try {
    const data = await apiCall('GET', `/content/${id}?type=${type}`);
    const item = data.items?.[0] || {};

    const html = `
      <h2>${item.title || item.name}</h2>
      <div class="approval-detail">
        <h3>Details</h3>
        <dl>
          <dt>Type:</dt><dd>${type}</dd>
          <dt>Status:</dt><dd>${item.approval_status}</dd>
          <dt>Submitted:</dt><dd>${new Date(item.created_at).toLocaleDateString()}</dd>
          <dt>By:</dt><dd>${item.submitted_by || 'Unknown'}</dd>
        </dl>

        ${item.description || item.body ? `
          <h3>Content</h3>
          <div class="preview">${item.description || item.body}</div>
        ` : ''}

        ${item.image ? `
          <h3>Image</h3>
          <img src="${item.image}" style="max-width:400px;border-radius:4px;">
        ` : ''}

        <div class="approval-actions" style="margin-top:20px;">
          <button class="dbtn dbtn-green" onclick="approveContent('${id}', '${type}')">Approve</button>
          <button class="dbtn dbtn-red" onclick="rejectContent('${id}', '${type}')">Reject</button>
          <button class="dbtn dbtn-ghost" data-close>Close</button>
        </div>
      </div>
    `;

    showModal(html);
  } catch (e) {
    showMessage('Error loading approval detail', true);
  }
}

/** Load and render homepage section visibility settings */
async function renderHomepageManager() {
  try {
    const data = await apiCall('GET', '/dashboard/homepage-sections');
    const sections = data.items || [];

    const html = sections.length ? `
      <div class="sections-grid">
        ${sections.map(s => `
          <div class="section-card">
            <div class="section-toggle">
              <label>
                <input type="checkbox" ${s.visible ? 'checked' : ''}
                       onchange="updateSectionVisibility('${s.section_key}', this.checked)">
                <strong>${s.title}</strong>
              </label>
            </div>
            <div class="section-order">
              <label>Order <input type="number" value="${s.display_order}"
                     onchange="updateSectionOrder('${s.section_key}', this.value)" min="1"></label>
            </div>
          </div>
        `).join('')}
      </div>
    ` : '<p>No sections</p>';

    const container = document.querySelector('[data-homepage]');
    if (container) container.innerHTML = html;
  } catch (e) {
    console.error('[homepage] load error:', e);
  }
}

/** Update section visibility */
async function updateSectionVisibility(key, visible) {
  try {
    await apiCall('PUT', `/dashboard/homepage-sections/${key}`, { visible });
    showMessage('Section updated');
  } catch (e) {
    showMessage('Error updating section', true);
  }
}

/** Update section display order */
async function updateSectionOrder(key, order) {
  try {
    await apiCall('PUT', `/dashboard/homepage-sections/${key}`, { display_order: parseInt(order) });
    showMessage('Order updated');
  } catch (e) {
    showMessage('Error updating order', true);
  }
}

/** Load analytics dashboard */
async function loadAnalyticsDashboard() {
  try {
    const data = await apiCall('GET', '/analytics/dashboard');

    const html = `
      <div class="analytics-grid">
        <div class="stat-box">
          <h3>${data.totalViews || 0}</h3>
          <p>Total Page Views</p>
        </div>
        <div class="stat-box">
          <h3>${data.uniqueUsers || 0}</h3>
          <p>Unique Visitors</p>
        </div>
        <div class="stat-box">
          <h3>${data.todayViews || 0}</h3>
          <p>Views Today</p>
        </div>
      </div>

      <h3 style="margin-top:30px;">Top Pages</h3>
      <table class="analytics-table">
        <thead>
          <tr><th>Page</th><th>Views</th></tr>
        </thead>
        <tbody>
          ${(data.topPages || []).map(p => `
            <tr><td>${p.page}</td><td>${p.count}</td></tr>
          `).join('')}
        </tbody>
      </table>
    `;

    const container = document.querySelector('[data-analytics]');
    if (container) container.innerHTML = html;
  } catch (e) {
    console.error('[analytics] load error:', e);
  }
}

/** Media upload handler */
async function handleMediaUpload(files) {
  if (!files || files.length === 0) return;

  for (const file of files) {
    const formData = new FormData();
    formData.append('file', file);

    try {
      const r = await fetch(`${API}/upload`, { method: 'POST', body: formData });
      if (r.ok) {
        const result = await r.json();
        showMessage(`Uploaded: ${result.filename}`);
        // Reload galleries or relevant list
        loadContentList('galleries');
      } else {
        showMessage('Upload failed', true);
      }
    } catch (e) {
      showMessage('Upload error', true);
    }
  }
}

/** Export dashboard report (CSV) */
async function exportDashboardReport() {
  try {
    const data = await apiCall('GET', '/dashboard/export');
    const csv = convertToCSV(data);
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `wgih-report-${new Date().toISOString().split('T')[0]}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  } catch (e) {
    showMessage('Export error', true);
  }
}

function convertToCSV(data) {
  // Simple CSV conversion — can be enhanced
  const rows = [];
  if (data.items) {
    const keys = Object.keys(data.items[0] || {});
    rows.push(keys.join(','));
    for (const item of data.items) {
      rows.push(keys.map(k => `"${item[k] || ''}"`).join(','));
    }
  }
  return rows.join('\n');
}

// Initialize extras when needed
document.addEventListener('DOMContentLoaded', () => {
  // Will be called when approval/homepage/analytics tabs are clicked
  window.loadApprovals = loadApprovals;
  window.approveContent = approveContent;
  window.rejectContent = rejectContent;
  window.viewApprovalDetail = viewApprovalDetail;
  window.renderHomepageManager = renderHomepageManager;
  window.updateSectionVisibility = updateSectionVisibility;
  window.updateSectionOrder = updateSectionOrder;
  window.loadAnalyticsDashboard = loadAnalyticsDashboard;
  window.handleMediaUpload = handleMediaUpload;
  window.exportDashboardReport = exportDashboardReport;
});
