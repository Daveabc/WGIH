/* Public solutions catalogue. Database records are authoritative; no sample fallback. */
(() => {
  const host = document.getElementById('solution-catalog');
  if (!host) return;
  const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const slug = (v) => String(v || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const panel = host.closest('[data-panel="solutions"]');
  const toolbar = document.createElement('div');
  toolbar.className = 'solution-catalog-tools';
  toolbar.style.cssText = 'display:flex;gap:10px;flex-wrap:wrap;align-items:center;margin:16px 0 20px';
  toolbar.innerHTML = '<input type="search" data-solution-search placeholder="Search solutions…" aria-label="Search solutions" style="flex:1;min-width:220px;padding:12px 14px;border:1px solid #cbd9d4;border-radius:8px">' +
    '<select data-solution-category aria-label="Filter by category" style="min-width:220px;padding:12px;border:1px solid #cbd9d4;border-radius:8px"><option value="all">All solution categories</option></select>';
  host.before(toolbar);
  const status = document.createElement('p');
  status.className = 'note'; status.setAttribute('aria-live','polite'); host.before(status);
  let items = [];
  function draw() {
    const q = toolbar.querySelector('[data-solution-search]').value.trim().toLowerCase();
    const category = toolbar.querySelector('[data-solution-category]').value;
    const shown = items.filter(x => (category === 'all' || (x.group_key || x.group) === category) && (!q || [x.title,x.sector,x.tagline,x.problem].join(' ').toLowerCase().includes(q)));
    status.textContent = `${shown.length} solution${shown.length === 1 ? '' : 's'} available`;
    host.innerHTML = shown.length ? shown.map(x => `<a class="panel solution-catalog-card" href="solution.html?id=${encodeURIComponent(x.id)}" style="display:block;text-decoration:none;transition:transform .2s,box-shadow .2s">
      <div style="display:flex;gap:12px;align-items:flex-start"><span style="flex:0 0 42px;width:42px;height:42px;border-radius:10px;background:#e8f2ee;color:#0b6b5a;display:grid;place-items:center"><i class="fas ${esc(x.icon || 'fa-earth-africa')}"></i></span><div><small style="color:#0b6b5a;font-weight:700;letter-spacing:.04em;text-transform:uppercase">${esc(x.sector || 'Geospatial solution')}</small><h3 style="margin:5px 0 7px">${esc(x.title)}</h3><p style="margin:0;color:#60756f">${esc(x.tagline || x.problem || '')}</p><span style="display:inline-block;margin-top:12px;color:#0b6b5a;font-weight:700">Explore solution <i class="fas fa-arrow-right"></i></span></div></div></a>`).join('') : '<div class="panel" style="grid-column:1/-1;text-align:center;padding:28px"><h3>No matching solutions</h3><p>Try another search or category. New solutions are added through the WGIH CMS.</p></div>';
  }
  fetch('/api/public/solutions?limit=500', {headers:{'Accept':'application/json'}})
    .then(r => { if (!r.ok) throw new Error('The solutions catalogue is temporarily unavailable.'); return r.json(); })
    .then(data => {
      items = Array.isArray(data.items) ? data.items : [];
      const cats = [...new Map(items.map(x => [x.group_key || x.group, x.sector || x.group_key || x.group]).filter(x => x[0])).entries()];
      const select = toolbar.querySelector('[data-solution-category]');
      cats.forEach(([key,label]) => { const o=document.createElement('option'); o.value=key; o.textContent=label; select.appendChild(o); });
      if (!items.length) { status.textContent = 'The solutions catalogue is being prepared.'; host.innerHTML = '<div class="panel" style="grid-column:1/-1;text-align:center;padding:30px"><h3>Solutions catalogue coming soon</h3><p>WGIH is preparing its international catalogue of space and geospatial solutions. Published entries will appear here.</p></div>'; return; }
      draw();
    })
    .catch(err => {
      // Frontend-only fallback: reuse the existing public WGIH.solutions content.
      // No database/API writes or replacement content are introduced.
      const fallback = window.WGIH && Array.isArray(window.WGIH.solutions) ? window.WGIH.solutions : [];
      if (fallback.length) {
        items = fallback.map(x => Object.assign({}, x, { group_key: x.group_key || x.group || 'service' }));
        const cats = [...new Map(items.map(x => [x.group_key, x.sector || x.group_key]).filter(x => x[0])).entries()];
        const select = toolbar.querySelector('[data-solution-category]');
        cats.forEach(([key,label]) => { const o=document.createElement('option'); o.value=key; o.textContent=label; select.appendChild(o); });
        status.textContent = 'Showing the existing WGIH solutions content while the live catalogue is unavailable.';
        draw();
      } else {
        status.textContent = err.message;
        host.innerHTML = '<div class="panel" style="grid-column:1/-1">Solutions could not be loaded. Please try again later.</div>';
      }
    });
  toolbar.addEventListener('input', draw);
  toolbar.addEventListener('change', draw);
})();
