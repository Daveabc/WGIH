/**
 * Page-view analytics tracker — fires on every page load
 * Logs: page URL, referrer, user agent to /api/analytics/pageview
 */

(function trackPageView() {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', track);
  } else {
    track();
  }

  function track() {
    // Don't track admin, login, or local dev
    if (location.pathname.includes('admin') || location.pathname.includes('login')) return;

    const payload = {
      page: location.pathname + location.search,
      referrer: document.referrer,
      userAgent: navigator.userAgent.substring(0, 200),
    };

    // Fire async, don't block page load
    navigator.sendBeacon && navigator.sendBeacon(
      '/api/analytics/pageview',
      JSON.stringify(payload)
    );
  }
})();
