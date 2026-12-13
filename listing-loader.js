/**
 * Listing Page Loaders — render solutions, companies, programs, etc. lists from API
 * Used by: solutions.html, business.html, academy.html, news.html, partners.html
 */

async function renderListingPage() {
  const page = document.body.dataset.page;
  if (!page) return;

  const pageType = getPageType(page);
  if (!pageType) return;

  try {
    const items = await loadListingItems(pageType);
    // Only replace static content when the API has actual data to show.
    // An empty response means the DB is not yet seeded or the server is
    // unavailable — in both cases the static markup is left untouched.
    if (!items.length) return;
    const html = renderListing(pageType, items);
    const container = document.getElementById('mount') || document.querySelector('main');
    if (container) container.innerHTML = html;
  } catch (e) {
    console.error(`[listing] render error for ${page}:`, e);
  }
}

function getPageType(page) {
  const map = {
    solutions: 'solutions',
    business: 'companies',
    academy: 'universities',
    news: 'articles',
    partners: 'partners',
    events: 'events',
  };
  return map[page];
}

async function loadListingItems(type) {
  const r = await fetch(`/api/public/${type}?limit=100`);
  if (!r.ok) return [];
  const data = await r.json();
  return data.items || [];
}

function renderListing(type, items) {
  const renders = {
    solutions: renderSolutionsListing,
    companies: renderCompaniesListing,
    universities: renderUniversitiesListing,
    articles: renderArticlesListing,
    partners: renderPartnersListing,
    events: renderEventsListing,
  };

  const renderer = renders[type];
  return renderer ? renderer(items) : `<p>No items</p>`;
}

function renderSolutionsListing(solutions) {
  return `
    <section class="solutions-grid">
      <h1>Geospatial Solutions</h1>
      <p class="intro">Space and geospatial technologies addressing global challenges.</p>
      <div class="cards-grid">
        ${solutions.map(s => `
          <div class="card">
            ${s.icon ? `<div class="icon"><i class="fas ${s.icon}"></i></div>` : ''}
            <h3>${s.title}</h3>
            <p class="sector">${s.sector || ''}</p>
            <p>${s.tagline || s.problem || ''}</p>
            <a href="solution.html?id=${s.id}" class="link">Learn more →</a>
          </div>
        `).join('')}
      </div>
    </section>
  `;
}

function renderCompaniesListing(companies) {
  return `
    <section class="companies-listing">
      <h1>Companies & Manufacturers</h1>
      <div class="list">
        ${companies.map(c => `
          <div class="company-card">
            <h3>${c.name}</h3>
            <p>${c.country || ''}</p>
            <p>${c.description || ''}</p>
            <a href="company.html?id=${c.id}" class="link">View profile →</a>
          </div>
        `).join('')}
      </div>
    </section>
  `;
}

function renderUniversitiesListing(universities) {
  return `
    <section class="universities-listing">
      <h1>Training & Academy</h1>
      <div class="programs-grid">
        ${universities.map(u => `
          <div class="program-card">
            <h3>${u.name}</h3>
            <p><strong>${u.level || 'Professional'}</strong> • ${u.duration || ''}</p>
            <p>${u.intro || ''}</p>
            <a href="university.html?id=${u.id}" class="link">Learn more →</a>
          </div>
        `).join('')}
      </div>
    </section>
  `;
}

function renderArticlesListing(articles) {
  return `
    <section class="articles-listing">
      <h1>News & Updates</h1>
      <div class="articles-grid">
        ${articles.map(a => `
          <div class="article-card">
            ${a.image ? `<img src="${a.image}" alt="${a.title}">` : ''}
            <h3>${a.title}</h3>
            <p class="date">${a.date || a.created_at?.split('T')[0] || ''}</p>
            <p class="category">${a.cat || a.category || ''}</p>
            <a href="article.html?id=${a.id}" class="link">Read more →</a>
          </div>
        `).join('')}
      </div>
    </section>
  `;
}

function renderPartnersListing(partners) {
  return `
    <section class="partners-listing">
      <h1>Partners</h1>
      <div class="partners-grid">
        ${partners.map(p => `
          <div class="partner-card">
            <h3>${p.name}</h3>
            <p>${p.description || ''}</p>
          </div>
        `).join('')}
      </div>
    </section>
  `;
}

function renderEventsListing(events) {
  return `
    <section class="events-listing">
      <h1>Events</h1>
      <div class="events-list">
        ${events.map(e => `
          <div class="event-card">
            <h3>${e.title}</h3>
            <p><strong>${e.date || ''}</strong> at ${e.location || 'TBD'}</p>
            <p>${e.description || ''}</p>
            <a href="event.html?id=${e.id}" class="link">Learn more →</a>
          </div>
        `).join('')}
      </div>
    </section>
  `;
}

// Initialize on page load
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', renderListingPage);
} else {
  renderListingPage();
}
