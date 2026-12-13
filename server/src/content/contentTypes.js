'use strict';

/**
 * Declarative config for every manageable content type. One generic repository
 * + route layer uses this so RBAC, country-scoping and the approval workflow are
 * enforced identically everywhere. `fields` lists client-writable columns.
 *
 * ownership:
 *   - countryScoped: true  → rows belong to a country; country_reps may only
 *     touch rows for their own country_id.
 *   - userOwned: true      → rows carry submitted_by; members may only touch
 *     their own rows.
 * idType: 'auto' = INTEGER autoincrement; 'slug' = caller/derived TEXT id.
 */

const TYPES = {
  countries: {
    table: 'countries',
    idType: 'slug',
    countryScoped: false,
    userOwned: false,
    fields: ['id', 'name', 'iso', 'flag', 'city', 'hero', 'intro', 'blurb', 'phone', 'email',
      'rep_name', 'rep_title', 'rep_bio', 'rep_photo', 'rep_email', 'rep_phone',
      'public_contact', 'map_x', 'map_y', 'details'],
    required: ['name'],
    adminOnly: false,
  },
  companies: {
    table: 'companies',
    idType: 'slug',
    countryScoped: true,
    userOwned: true,
    fields: ['id', 'name', 'line', 'category', 'category_id', 'country', 'iso', 'flag',
      'image', 'intro', 'capacity', 'contact_person', 'contact_phone', 'contact_email',
      'contact_wechat', 'contact_address', 'price', 'logo', 'website', 'featured', 'country_id'],
    required: ['name'],
  },
  investors: {
    table: 'investors',
    idType: 'slug',
    countryScoped: true,
    userOwned: true,
    fields: ['id', 'name', 'headline', 'country', 'photo', 'background', 'budget_range', 'country_id'],
    required: ['name'],
  },
  programs: {
    table: 'programs',
    idType: 'slug',
    countryScoped: true,
    userOwned: true,
    fields: ['id', 'title', 'summary', 'description', 'organizer', 'dates', 'country', 'mode', 'funding', 'image', 'link', 'featured', 'country_id'],
    required: ['title'],
  },
  events: {
    table: 'events',
    idType: 'slug',
    countryScoped: true,
    userOwned: true,
    fields: ['id', 'title', 'date', 'where_text', 'status', 'image', 'summary', 'description', 'link', 'featured', 'country_id'],
    required: ['title'],
  },
  articles: {
    table: 'articles',
    idType: 'slug',
    countryScoped: true,
    userOwned: true,
    fields: ['id', 'title', 'headline', 'cat', 'date', 'image', 'body', 'link', 'featured', 'country_id'],
    required: ['title'],
  },
  announcements: {
    table: 'announcements',
    idType: 'auto',
    countryScoped: true,
    userOwned: true,
    fields: ['title', 'body', 'link', 'starts_at', 'ends_at', 'country_id'],
    required: ['title'],
  },
  galleries: {
    table: 'galleries',
    appendOrder: true,
    idType: 'auto',
    countryScoped: true,
    userOwned: true,
    fields: ['title', 'image', 'caption', 'kind', 'source_type', 'source_id', 'country_id'],
    required: ['image'],
  },
  opportunities: {
    table: 'opportunities',
    idType: 'auto',
    countryScoped: true,
    userOwned: true,
    fields: ['title', 'role', 'where_text', 'need', 'country_id'],
    required: ['title'],
  },
  partners: {
    table: 'partners',
    appendOrder: true,
    idType: 'auto',
    countryScoped: false,
    userOwned: false,
    fields: ['name', 'logo', 'url', 'category', 'description'],
    required: ['name'],
    adminOnly: true, // partners are a global/admin-managed list
  },
  hero_slides: {
    table: 'hero_slides',
    appendOrder: true,
    idType: 'auto',
    countryScoped: false,
    userOwned: false,
    fields: ['image', 'heading', 'subheading', 'description', 'primary_label', 'primary_href', 'secondary_label', 'secondary_href'],
    required: ['image'],
    adminOnly: true,
  },
  solutions: {
    table: 'solutions',
    idType: 'slug',
    countryScoped: false,
    userOwned: false,
    fields: ['id', 'title', 'group_key', 'sector', 'image', 'icon', 'tagline', 'banner', 'problem', 'workflow', 'data', 'software', 'hardware', 'outputs', 'benefits', 'scenarios', 'gallery', 'cases', 'stats', 'implementation'],
    required: ['title'],
    adminOnly: true,
  },
  universities: {
    table: 'universities',
    idType: 'slug',
    countryScoped: false,
    userOwned: false,
    fields: ['id', 'name', 'country', 'level', 'mode', 'start_date', 'end_date', 'duration', 'capacity', 'image', 'intro', 'content', 'admission', 'outcomes', 'cost', 'contact_name', 'contact_email', 'contact_phone', 'link', 'registration_link', 'featured'],
    required: ['name'],
    adminOnly: true,
  },
  ventures: {
    table: 'ventures',
    idType: 'slug',
    countryScoped: false,
    userOwned: false,
    fields: ['id', 'title', 'description', 'category', 'status', 'start_date', 'end_date', 'partners', 'regions', 'budget', 'funding_sources', 'image', 'logo', 'website', 'contact_name', 'contact_email'],
    required: ['title'],
    adminOnly: true,
  },
};

function get(typeName) {
  return Object.prototype.hasOwnProperty.call(TYPES, typeName) ? TYPES[typeName] : null;
}

module.exports = { TYPES, get };
