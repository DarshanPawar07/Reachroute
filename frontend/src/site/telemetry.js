import { inject, pageview } from '@vercel/analytics';
import { injectSpeedInsights } from '@vercel/speed-insights';
import { PATHS } from './siteConfig.js';

const origin = 'https://www.reachroute.online';
// Opt in only static pages. Exclude even public tools and contact forms.
const pages = new Set([
  PATHS.home, PATHS.features, PATHS.whatsapp, PATHS.pricing, PATHS.about,
  PATHS.fees, PATHS.timetable, PATHS.excel, PATHS.terms, PATHS.privacy, PATHS.refunds,
]);

function cleanPage() {
  try {
    const { pathname, href } = window.location;
    if (!pages.has(pathname) || href !== origin + pathname) return false;
    if (navigator.globalPrivacyControl || navigator.doNotTrack === '1' || localStorage.getItem('token')) return false;
    // The analytics script can independently read document.referrer.
    if (document.referrer) {
      const ref = new URL(document.referrer);
      if (ref.href !== ref.origin + '/' && !(ref.origin === origin &&
          pages.has(ref.pathname) && ref.href === origin + ref.pathname)) return false;
    }
    return true;
  } catch {
    return false;
  }
}

// Once the document enters a private flow, leave telemetry off until a clean reload.
let stopped = !cleanPage();
let previous;
function allowed() {
  if (!cleanPage()) stopped = true;
  return !stopped;
}

function filter(event) {
  if (!allowed() || !['pageview', 'vital'].includes(event?.type)) return null;
  const path = window.location.pathname;
  if (event.url !== origin + path && event.url !== path) return null;
  const clean = { type: event.type, url: origin + path };
  return event.type === 'vital' ? { ...clean, route: path } : clean;
}

export function reportPublicPage() {
  if (!import.meta.env.PROD || !allowed()) return;
  const path = window.location.pathname;
  if (path === previous) return;
  if (!previous) {
    inject({ disableAutoTrack: true, beforeSend: filter, debug: false });
    injectSpeedInsights({ beforeSend: filter, softNavs: false, debug: false });
  }
  previous = path;
  pageview({ path, route: path });
}
