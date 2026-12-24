// Everything search engines read about the public pages: titles, descriptions, canonical links, social previews,
// structured data (JSON-LD), the sitemap and robots.txt. One table, used by the build step (to write the HTML
// for each page ahead of time) and by the browser (to keep the title right when someone clicks between pages).
import { ABOUT, PRICING_FAQ } from './content.js';
import { PLANS } from './plans.js';
import { PATHS, SITE } from './siteConfig.js';

const crumb = (name, path) => ({ name, path });
const HOME = crumb('Home', PATHS.home);

const entries = [
  ['home', 'Home', 'WhatsApp reminders for coaching classes | Reachroute', 'Prepare class updates and fee reminders from Excel, schedule personalised WhatsApp messages and check delivery. Start with 50 messages total.'],
  ['features', 'Features', 'WhatsApp scheduling, contact lists and reports | Reachroute', 'See how to organise batches, reuse templates and check who received a WhatsApp update. Understand the limits and ban risk before connecting.'],
  ['whatsapp', 'WhatsApp setup', 'How to link your WhatsApp number to Reachroute', 'Link by QR or phone code, check a sample message and review delivery and STOP replies. Learn why WhatsApp may ban a linked number.'],
  ['email', 'Email', 'Bulk email coming soon | Reachroute', 'Email campaigns are paused. Sign in to review past campaigns and remove saved connections.', true],
  ['instagram', 'Instagram', 'Instagram messaging coming soon | Reachroute', 'Instagram messaging is unavailable. Explore the current WhatsApp tools and contact list features.', true],
  ['facebook', 'Facebook', 'Facebook messaging coming soon | Reachroute', 'Facebook messaging is unavailable. Find out what you can do today with WhatsApp lists and reminders.', true],
  ['pricing', 'Pricing', 'WhatsApp plans in India from ₹399/month | Reachroute', 'Compare 50 free messages total, Pro at ₹399/month and Premium at ₹899/month. Check daily limits, annual prices and manual UPI activation.'],
  ['about', 'About', 'About Reachroute and how messaging works', 'Why Reachroute focuses on reminders for coaching classes and small businesses in India, and what to consider before connecting WhatsApp.'],
  ['contact', 'Contact', 'Contact Reachroute for support or UPI payment help', 'Ask about your account, payment reference or plan limits. Get help with contact imports and WhatsApp campaign reports.'],
  ['fees', 'Fee reminders', 'Fee reminder message to parents: 3 WhatsApp templates', 'Copy a polite school or coaching fee reminder for parents before the due date, on the day or after a missed payment. Includes examples in rupees.'],
  ['timetable', 'Timetable changes', 'Class timetable change message to parents | Templates', 'Tell parents exactly which class moved, the old and new timings, venue and pickup time. Copy a one-day or recurring schedule change example.'],
  ['excel', 'Excel to WhatsApp', 'How to send WhatsApp messages from Excel | Reachroute', 'Prepare names and phone numbers, select rows and columns, check personalisation and avoid duplicate reminders when importing Excel contacts.'],
  ['generator', 'Fee reminder generator', 'Free fee reminder message generator for parents', 'Enter a fee amount, due date and class to draft a polite WhatsApp reminder. Copy the message without uploading student details or signing up.'],
  ['cleaner', 'CSV phone cleaner', 'CSV phone number cleaner for Indian mobile lists', 'Clean Indian mobile numbers in a CSV column, remove duplicates and download a new list. Your file stays in your browser.'],
  ['terms', 'Terms', 'Reachroute terms of service for WhatsApp messaging', 'Read the terms for WhatsApp campaigns, recipient consent, opt-outs, account restrictions and prepaid UPI plans.'],
  ['privacy', 'Privacy', 'Reachroute privacy policy and contact data', 'Learn how Reachroute handles contact lists, linked accounts, campaign history and requests to remove personal data.'],
  ['refunds', 'Refunds', 'UPI payments, cancellations and refunds | Reachroute', 'Find out how manual UPI activation works, when a plan expires and how to request a refund or report a duplicate payment.'],
];
export const PAGES = entries.map(([key, name, title, description, noindex = false]) => ({
  key, path: PATHS[key], name, title, description, noindex,
  crumbs: key === 'home' ? null : [HOME, crumb(name, PATHS[key])],
  faq: key === 'pricing' ? PRICING_FAQ : null,
}));

export const NOINDEX = {
  [PATHS.login]: { title: 'Log in | Reachroute', description: 'Log in to Reachroute to send your next WhatsApp campaign.' },
  [PATHS.register]: { title: 'Create your free account | Reachroute', description: 'Create a free Reachroute account. No card needed.' },
  '/404': { title: 'Page not found | Reachroute', description: 'This page does not exist.' },
};

export const pageFor = (path) => PAGES.find((p) => p.path === path);

const abs = (origin, path) => `${origin}${path === '/' ? '/' : path}`;

function organization(origin) {
  return {
    '@type': 'Organization',
    '@id': `${origin}/#organization`,
    name: SITE.name,
    url: `${origin}/`,
    logo: `${origin}/favicon.svg`,
    ...(SITE.contactEmail ? { email: SITE.contactEmail, contactPoint: [{ '@type': 'ContactPoint', contactType: 'customer support', email: SITE.contactEmail, availableLanguage: 'English' }] } : {}),
  };
}

function softwareApplication(origin) {
  return {
    '@type': 'SoftwareApplication',
    '@id': `${origin}/#software`,
    name: SITE.name,
    url: `${origin}/`,
    applicationCategory: 'BusinessApplication',
    operatingSystem: 'Web',
    description: SITE.tagline,
    offers: PLANS.flatMap(p => (p.price ? [['monthly', p.price], ['yearly', p.price * 10]] : [['50 messages total', 0]])
      .map(([period, price]) => ({ '@type': 'Offer', name: p.name + ' ' + period, price: String(price), priceCurrency: 'INR', url: origin + '/pricing' }))),
    publisher: { '@id': `${origin}/#organization` },
  };
}

/** What a page tells search engines and social apps. `origin` is the site address, like https://example.com. */
export function headFor(path, origin) {
  const page = pageFor(path);
  const quiet = NOINDEX[path];
  const meta = page || quiet || NOINDEX['/404'];
  const canonical = abs(origin, page ? path : path);
  const jsonLd = [];

  if (page) {
    if (path === PATHS.home) {
      jsonLd.push({
        '@context': 'https://schema.org',
        '@graph': [
          organization(origin),
          { '@type': 'WebSite', '@id': `${origin}/#website`, url: `${origin}/`, name: SITE.name, description: SITE.tagline, publisher: { '@id': `${origin}/#organization` }, inLanguage: 'en' },
          softwareApplication(origin),
        ],
      });
    }
    if (page.crumbs) {
      jsonLd.push({
        '@context': 'https://schema.org',
        '@type': 'BreadcrumbList',
        itemListElement: page.crumbs.map((c, i) => ({ '@type': 'ListItem', position: i + 1, name: c.name, item: abs(origin, c.path) })),
      });
    }
    if (page.faq?.length) {
      jsonLd.push({
        '@context': 'https://schema.org',
        '@type': 'FAQPage',
        mainEntity: page.faq.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })),
      });
    }
    if (path === PATHS.about) jsonLd.push({ '@context': 'https://schema.org', '@type': 'AboutPage', name: meta.title, url: canonical, description: ABOUT.lead });
    if (path === PATHS.contact) jsonLd.push({ '@context': 'https://schema.org', '@type': 'ContactPage', name: meta.title, url: canonical });
  }

  return {
    title: meta.title,
    description: meta.description,
    canonical,
    robots: page && !page.noindex ? 'index, follow, max-image-preview:large' : 'noindex, nofollow',
    og: {
      type: 'website',
      siteName: SITE.name,
      title: meta.title,
      description: meta.description,
      url: canonical,
      image: `${origin}/reachroute-share.png`,
      imageAlt: `${SITE.name}: ${SITE.tagline}`,
      locale: 'en_IN',
    },
    jsonLd,
  };
}

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
/** JSON for a <script> tag: "<" is escaped so text can never close the tag early. */
const safeJson = (obj) => JSON.stringify(obj).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');

/** The <head> tags for one page, as HTML text (the build step puts these in each page's file). */
export function headHtml(h) {
  const lines = [
    `<title>${esc(h.title)}</title>`,
    `<meta name="description" content="${esc(h.description)}" />`,
    `<meta name="robots" content="${esc(h.robots)}" />`,
    `<link rel="canonical" href="${esc(h.canonical)}" />`,
    `<meta property="og:type" content="${h.og.type}" />`,
    `<meta property="og:site_name" content="${esc(h.og.siteName)}" />`,
    `<meta property="og:title" content="${esc(h.og.title)}" />`,
    `<meta property="og:description" content="${esc(h.og.description)}" />`,
    `<meta property="og:url" content="${esc(h.og.url)}" />`,
    `<meta property="og:image" content="${esc(h.og.image)}" />`,
    `<meta property="og:image:width" content="1200" />`,
    `<meta property="og:image:height" content="630" />`,
    `<meta property="og:image:alt" content="${esc(h.og.imageAlt)}" />`,
    `<meta property="og:locale" content="${h.og.locale}" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:title" content="${esc(h.og.title)}" />`,
    `<meta name="twitter:description" content="${esc(h.og.description)}" />`,
    `<meta name="twitter:image:alt" content="${esc(h.og.imageAlt)}" />`,
    `<meta name="twitter:image" content="${esc(h.og.image)}" />`,
    ...h.jsonLd.map((j) => `<script type="application/ld+json" data-seo="jsonld">${safeJson(j)}</script>`),
  ];
  return lines.join('\n    ');
}

export function sitemapXml(origin) {
  const urls = PAGES.filter(p => !p.noindex).map(p => '  <url><loc>' + esc(abs(origin, p.path)) + '</loc></url>');
  return ['<?xml version="1.0" encoding="UTF-8"?>', '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">', ...urls, '</urlset>', ''].join('\n');
}

export function robotsTxt(origin) {
  return 'User-agent: *\nAllow: /\nSitemap: ' + origin + '/sitemap.xml\n';
}

/** Problems with the table above, for the build to warn about (titles and descriptions that search engines cut short, repeats). */
export function checkPages() {
  const problems = [];
  const seen = new Map();
  for (const p of PAGES) {
    if (p.title.length > 62) problems.push(`${p.path}: title is ${p.title.length} characters (keep it to about 60)`);
    if (p.description.length > 165) problems.push(`${p.path}: description is ${p.description.length} characters (keep it to about 160)`);
    if (p.description.length < 70) problems.push(`${p.path}: description is short (${p.description.length} characters)`);
    for (const key of ['title', 'description']) {
      const k = `${key}:${p[key]}`;
      if (seen.has(k)) problems.push(`${p.path}: same ${key} as ${seen.get(k)}`);
      seen.set(k, p.path);
    }
  }
  return problems;
}
