/**
 * Homepage Loader — dynamically render hero slides, announcements, featured content
 */

async function renderHomepage() {
  const page = document.body.dataset.page;
  if (page !== 'home') return;

  try {
    // Load hero slides
    const heroSlides = await loadPublicContent('hero_slides');
    renderHeroSlider(heroSlides);

    // Load announcements
    const announcements = await loadPublicContent('announcements');
    renderAnnouncementsBanner(announcements);

    // Load featured companies
    const companies = await loadPublicContent('companies');
    renderFeaturedCompanies(companies.slice(0, 6));

    // Load featured events
    const events = await loadPublicContent('events');
    renderUpcomingEvents(events.slice(0, 3));

    // Load featured news
    const news = await loadPublicContent('articles');
    renderNewsSidebar(news.slice(0, 3));

  } catch (e) {
    console.error('[homepage] load error:', e);
  }
}

async function loadPublicContent(type) {
  const r = await fetch(`/api/public/${type}?limit=50`);
  if (!r.ok) return [];
  const data = await r.json();
  return data.items || [];
}

function renderHeroSlider(slides) {
  const container = document.querySelector('[data-hero-slider]') ||
                   document.querySelector('.hero-carousel') ||
                   document.querySelector('[data-hero]');
  if (!container) return;

  if (slides.length === 0) {
    console.warn('[homepage] no hero slides found');
    return;
  }

  const html = `
    <div class="slider">
      <div class="slides">
        ${slides.map((s, i) => `
          <div class="slide ${i === 0 ? 'active' : ''}">
            <img src="${s.image}" alt="${s.heading}">
            <div class="slide-content">
              <h1>${s.heading || ''}</h1>
              <p>${s.subheading || ''}</p>
              ${s.primary_label ? `<a href="${s.primary_href || '#'}" class="btn btn-primary">${s.primary_label}</a>` : ''}
            </div>
          </div>
        `).join('')}
      </div>
      <div class="slider-nav">
        ${slides.map((_, i) => `<button class="dot ${i === 0 ? 'active' : ''}" data-slide="${i}"></button>`).join('')}
      </div>
    </div>
  `;

  container.innerHTML = html;

  // Auto-rotate slides
  let current = 0;
  setInterval(() => {
    current = (current + 1) % slides.length;
    document.querySelectorAll('.slide').forEach((s, i) => s.classList.toggle('active', i === current));
    document.querySelectorAll('.dot').forEach((d, i) => d.classList.toggle('active', i === current));
  }, 5000);

  // Dot navigation
  document.querySelectorAll('.dot').forEach(dot => {
    dot.addEventListener('click', () => {
      current = Number(dot.dataset.slide);
      document.querySelectorAll('.slide').forEach((s, i) => s.classList.toggle('active', i === current));
      document.querySelectorAll('.dot').forEach((d, i) => d.classList.toggle('active', i === current));
    });
  });
}

function renderAnnouncementsBanner(announcements) {
  if (announcements.length === 0) return;

  const container = document.querySelector('[data-announcements-banner]') ||
                   document.querySelector('.announcements-banner');
  if (!container) return;

  const featured = announcements[0];
  const html = `
    <div class="announcement-box">
      <i class="fas fa-megaphone"></i>
      <h3>${featured.title}</h3>
      <p>${featured.message || featured.body || ''}</p>
    </div>
  `;

  container.innerHTML = html;
}

function renderFeaturedCompanies(companies) {
  const container = document.querySelector('[data-featured-companies]') ||
                   document.querySelector('.companies-carousel');
  if (!container || companies.length === 0) return;

  const html = `
    <section class="featured-companies">
      <h2>Featured Companies</h2>
      <div class="carousel">
        ${companies.map(c => `
          <div class="company-item">
            ${c.logo ? `<img src="${c.logo}" alt="${c.name}">` : `<div class="placeholder">${c.name}</div>`}
            <h4>${c.name}</h4>
            <p>${c.country || ''}</p>
          </div>
        `).join('')}
      </div>
    </section>
  `;

  container.innerHTML = html;
}

function renderUpcomingEvents(events) {
  const container = document.querySelector('[data-upcoming-events]') ||
                   document.querySelector('.upcoming-events');
  if (!container || events.length === 0) return;

  const html = `
    <section class="events-preview">
      <h2>Upcoming Events</h2>
      <div class="events-list">
        ${events.map(e => `
          <div class="event-preview">
            <h4>${e.title}</h4>
            <p class="date"><i class="fas fa-calendar"></i> ${e.date || 'TBD'}</p>
            <p class="location"><i class="fas fa-map-marker"></i> ${e.location || 'Online'}</p>
            <a href="event.html?id=${e.id}" class="link">Learn more →</a>
          </div>
        `).join('')}
      </div>
    </section>
  `;

  container.innerHTML = html;
}

function renderNewsSidebar(articles) {
  const container = document.querySelector('[data-news-sidebar]') ||
                   document.querySelector('.news-sidebar');
  if (!container || articles.length === 0) return;

  const html = `
    <aside class="news-sidebar">
      <h3>Latest News</h3>
      ${articles.map(a => `
        <div class="news-item">
          ${a.image ? `<img src="${a.image}" alt="${a.title}">` : ''}
          <h4>${a.title}</h4>
          <p class="date">${a.date || a.created_at?.split('T')[0] || ''}</p>
          <a href="article.html?id=${a.id}">Read →</a>
        </div>
      `).join('')}
    </aside>
  `;

  container.innerHTML = html;
}

// Initialize
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', renderHomepage);
} else {
  renderHomepage();
}
