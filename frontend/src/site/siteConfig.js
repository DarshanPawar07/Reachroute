// The facts about the business that appear on the public pages. Change them here, nowhere else.

import { API_BASE } from '../lib/apiBase.js';

const env = import.meta.env || {};

export const SITE = {
  name: 'Reachroute',
  tagline: 'WhatsApp reminders for coaching classes and small businesses',
  // Shown on the Contact page and in search results. Set VITE_CONTACT_EMAIL in the frontend environment (Vercel / Netlify).
  contactEmail: env.VITE_CONTACT_EMAIL || '',
  // The legal name of whoever runs the service, for the footer and the About page. Set VITE_LEGAL_NAME to your own.
  operator: env.VITE_LEGAL_NAME || '',
  // How quickly you answer messages. Only promise what you will keep.
  replyTime: 'We usually reply within two working days.',
  // The backend address (legal pages are served from there).
  apiBase: API_BASE,
};

/** Paths of the pages that need no login. Used by links, the sitemap and the pre-render step. */
export const PATHS = {
  home: '/',
  features: '/features',
  whatsapp: '/features/bulk-whatsapp-messaging',
  email: '/features/bulk-email-sending',
  instagram: '/features/bulk-instagram-messaging',
  facebook: '/features/bulk-facebook-messaging',
  pricing: '/pricing',
  about: '/about',
  contact: '/contact',
  fees: '/guides/fee-reminder-message-to-parents',
  timetable: '/guides/class-timetable-change-message',
  excel: '/guides/send-whatsapp-messages-from-excel',
  generator: '/tools/fee-reminder-generator',
  cleaner: '/tools/csv-phone-cleaner',
  terms: '/legal/terms',
  privacy: '/legal/privacy',
  refunds: '/legal/refunds',
  login: '/login',
  register: '/register',
};
