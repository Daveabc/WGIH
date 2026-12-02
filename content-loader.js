/**
 * API Content Loader — shared utility for all pages to fetch published content.
 * Replaces hardcoded WGIH.* calls with fetch from /api/public/:type.
 * Falls back to empty array if API unavailable (graceful degradation).
 */

const ContentLoader = {
  API_BASE: '/api/public',
  cache: {},

  async load(type, filters = {}) {
    const key = `${type}:${JSON.stringify(filters)}`;
    if (this.cache[key]) return this.cache[key];

    try {
      const q = new URLSearchParams(filters);
      const url = `${this.API_BASE}/${type}?${q}`;
      const r = await fetch(url);
      if (!r.ok) throw new Error(`${r.status}`);
      const data = await r.json();
      this.cache[key] = data.items || [];
      return this.cache[key];
    } catch (e) {
      console.warn(`[ContentLoader] load ${type} failed:`, e.message);
      return [];
    }
  },

  async loadById(type, id) {
    const items = await this.load(type);
    return items.find(it => it.id === id);
  }
};

// Fallback for pages that render at page-load time (before DOM ready)
window.ContentLoader = ContentLoader;
