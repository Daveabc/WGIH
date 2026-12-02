/**
 * Detail Page Loaders — dynamically render solution, company, investor, etc. pages
 * from database instead of hardcoded content.js
 */

async function renderDetailPage() {
  const page = document.body.dataset.page;
  if (!page) return;

  const id = getDetailIdFromUrl();
  if (!id) {
    console.warn(`[detail] no ID found in URL for page: ${page}`);
    return;
  }

  try {
    const item = await loadDetailItem(page, id);
    if (!item) {
      document.getElementById('mount').innerHTML = '<p>Item not found</p>';
      return;
    }

    const html = renderDetail(page, item);
    document.getElementById('mount').innerHTML = html;
  } catch (e) {
    console.error(`[detail] render error:`, e);
    document.getElementById('mount').innerHTML = '<p>Error loading page</p>';
  }
}

function getDetailIdFromUrl() {
  const params = new URLSearchParams(location.search);
  return params.get('id') || location.hash.slice(1);
}

async function loadDetailItem(type, id) {
  const r = await fetch(`/api/public/${type}?id=${id}`);
  if (!r.ok) return null;
  const data = await r.json();
  return data.items?.[0] || null;
}

function renderDetail(type, item) {
  const renders = {
    solutions: renderSolutionDetail,
    universities: renderUniversityDetail,
    ventures: renderVentureDetail,
    companies: renderCompanyDetail,
    investors: renderInvestorDetail,
    programs: renderProgramDetail,
    events: renderEventDetail,
    articles: renderArticleDetail,
  };

  const renderer = renders[type];
  return renderer ? renderer(item) : `<p>Unknown type: ${type}</p>`;
}

function renderSolutionDetail(s) {
  const workflow = s.workflow ? JSON.parse(s.workflow) : [];
  const scenarios = s.scenarios ? JSON.parse(s.scenarios) : [];
  const outputs = s.outputs ? JSON.parse(s.outputs) : [];

  return `
    <div class="detail-hero" style="background: url('${s.banner || s.image}') center/cover;">
      <h1>${s.title}</h1>
      <p>${s.tagline || s.sector || ''}</p>
    </div>
    <div class="detail-content">
      <section>
        <h2>The Problem</h2>
        <p>${s.problem || ''}</p>
      </section>
      <section>
        <h2>Workflow</h2>
        <ol>${workflow.map(w => `<li>${w}</li>`).join('')}</ol>
      </section>
      <section>
        <h2>Outputs</h2>
        <ul>${outputs.map(o => `<li>${o}</li>`).join('')}</ul>
      </section>
      <section>
        <h2>Scenarios</h2>
        ${scenarios.map(s => `<div class="scenario"><h3>${s.title || ''}</h3><p>${s.description || ''}</p></div>`).join('')}
      </section>
      <section style="margin-top:40px;padding-top:20px;border-top:1px solid #ddd;">
        <button class="btn btn-green" onclick="openAssist('solution', '${s.title}')">
          <i class="fas fa-hand-holding-heart"></i> Request WGIH Assistance
        </button>
        <button class="btn btn-outline" onclick="openRequest('${s.title}')">
          <i class="fas fa-comment-dots"></i> Send a Request
        </button>
      </section>
    </div>
  `;
}

function renderUniversityDetail(u) {
  const content = u.content ? JSON.parse(u.content) : [];
  const outcomes = u.outcomes ? JSON.parse(u.outcomes) : [];

  return `
    <div class="detail-hero">
      <h1>${u.name}</h1>
      <p>${u.level || ''} • ${u.mode || ''} • ${u.duration || ''}</p>
    </div>
    <div class="detail-content">
      <section>
        <p>${u.intro || ''}</p>
      </section>
      <section>
        <h2>Course Content</h2>
        ${content.map(c => `<div class="course"><h3>${c.title || ''}</h3><p>${c.description || ''}</p></div>`).join('')}
      </section>
      <section>
        <h2>Learning Outcomes</h2>
        <ul>${outcomes.map(o => `<li>${o}</li>`).join('')}</ul>
      </section>
      ${u.contact_email ? `<p><strong>Contact:</strong> <a href="mailto:${u.contact_email}">${u.contact_email}</a></p>` : ''}
    </div>
  `;
}

function renderVentureDetail(v) {
  const partners = v.partners ? JSON.parse(v.partners) : [];
  const regions = v.regions ? JSON.parse(v.regions) : [];

  return `
    <div class="detail-hero">
      <h1>${v.title}</h1>
      <p>${v.category || ''} • ${v.status || ''}</p>
    </div>
    <div class="detail-content">
      <section>
        <p>${v.description || ''}</p>
      </section>
      ${regions.length ? `<section><h2>Regions</h2><p>${regions.join(', ')}</p></section>` : ''}
      ${partners.length ? `<section><h2>Partners</h2><ul>${partners.map(p => `<li>${p}</li>`).join('')}</ul></section>` : ''}
      ${v.website ? `<p><a href="${v.website}" target="_blank">Learn more →</a></p>` : ''}
    </div>
  `;
}

function renderCompanyDetail(c) {
  return `
    <div class="detail-hero">
      <h1>${c.name}</h1>
      <p>${c.country || ''}</p>
    </div>
    <div class="detail-content">
      <section><p>${c.description || ''}</p></section>
      ${c.website ? `<p><a href="${c.website}" target="_blank">Visit website →</a></p>` : ''}
    </div>
  `;
}

function renderInvestorDetail(inv) {
  return `
    <div class="detail-hero">
      <h1>${inv.name}</h1>
    </div>
    <div class="detail-content">
      <section><p>${inv.focus || ''}</p></section>
      ${inv.website ? `<p><a href="${inv.website}" target="_blank">Visit website →</a></p>` : ''}
    </div>
  `;
}

function renderProgramDetail(p) {
  return `
    <div class="detail-hero"><h1>${p.title}</h1><p>${p.level || ''}</p></div>
    <div class="detail-content"><section><p>${p.description || ''}</p></section></div>
  `;
}

function renderEventDetail(e) {
  return `
    <div class="detail-hero"><h1>${e.title}</h1><p>${e.date || ''} • ${e.location || ''}</p></div>
    <div class="detail-content"><section><p>${e.description || ''}</p></section></div>
  `;
}

function renderArticleDetail(a) {
  return `
    <div class="detail-hero"><h1>${a.title}</h1><p>${a.date || ''} • ${a.cat || a.category || ''}</p></div>
    <div class="detail-content"><section><p>${(a.body || a.content || '').replace(/\n/g, '</p><p>')}</p></section></div>
  `;
}

// Initialize on page load
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', renderDetailPage);
} else {
  renderDetailPage();
}
