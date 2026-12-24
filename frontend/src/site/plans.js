// The plans shown on the Home, Pricing and channel pages.
//
// These pages are built ahead of time, so they cannot ask the server. The numbers here are the STARTING plans from
// backend/src/plans/defaults.js. If you change a plan in Admin > Plans, change it here too (and rebuild the site).
// The Billing page inside the app (after login) always shows the live prices and limits.
//
// Free is a one-time allowance that never refills. Pro and Premium are paid every month or every year through Razorpay.
// Business is arranged by email.

export const CURRENCY = 'INR';

export const PLANS = [
  {
    key: 'free',
    name: 'Free',
    price: 0,
    priceLabel: '₹0',
    period: 'no time limit',
    yearlyLabel: null,
    blurb: 'Try Reachroute with real messages. The allowance is yours to keep, but it does not refill.',
    cta: { label: 'Start free', to: '/register' },
    limits: {
      included: '50 WhatsApp messages, once',
      whatsappPerDay: 'Within the 50 included',
      whatsappPerHour: '10',
      whatsappUpload: '50 contacts',
      activeCampaigns: '1',
      lists: '3 lists of up to 500 contacts',
      templates: '5',
      attachments: '5 MB on WhatsApp',
    },
    highlights: ['50 WhatsApp messages in total', 'Does not refill: choose a plan to keep sending', '1 campaign at a time', 'Every feature included'],
  },
  {
    key: 'pro',
    name: 'Pro',
    price: 399,
    priceLabel: '₹399',
    period: 'a month',
    yearlyLabel: '₹3,990 a year (2 months free)',
    blurb: 'For a shop, a class or a freelancer who messages customers every week.',
    cta: { label: 'Choose Pro', to: '/billing?plan=pro' },
    limits: {
      included: '5,000 messages a month',
      whatsappPerDay: '200',
      whatsappPerHour: '40',
      whatsappUpload: '200 contacts',
      activeCampaigns: '3',
      lists: '20 lists of up to 5,000 contacts',
      templates: '50',
      attachments: '16 MB on WhatsApp',
    },
    highlights: ['5,000 messages a month', '200 WhatsApp a day', '3 campaigns running at once', 'Cancel any time'],
  },
  {
    key: 'premium',
    name: 'Premium',
    price: 799,
    priceLabel: '₹799',
    period: 'a month',
    yearlyLabel: '₹7,990 a year (2 months free)',
    blurb: 'For teams that run several campaigns a week.',
    cta: { label: 'Choose Premium', to: '/billing?plan=premium' },
    limits: {
      included: '20,000 messages a month',
      whatsappPerDay: '500',
      whatsappPerHour: '60',
      whatsappUpload: '500 contacts',
      activeCampaigns: '10',
      lists: '100 lists of up to 20,000 contacts',
      templates: '200',
      attachments: '16 MB on WhatsApp',
    },
    highlights: ['20,000 messages a month', '500 WhatsApp a day', '10 campaigns running at once', 'Cancel any time'],
  },
  {
    key: 'business',
    name: 'Business',
    price: null,
    priceLabel: 'Custom',
    period: 'priced to your volume',
    yearlyLabel: null,
    blurb: 'Several numbers, higher volumes, or Instagram and Facebook when they arrive.',
    cta: { label: 'Talk to us', to: '/contact?topic=plans&plan=business' },
    limits: null,
    highlights: ['Limits set for your volume', 'Help with setup and sender reputation', 'First in line for Instagram and Facebook'],
  },
];

/** Rows of the comparison table on the Pricing page. */
export const COMPARE_ROWS = [
  { label: 'Messages included', key: 'included' },
  { label: 'WhatsApp messages per day', key: 'whatsappPerDay' },
  { label: 'WhatsApp messages per hour', key: 'whatsappPerHour' },
  { label: 'Contacts per WhatsApp upload', key: 'whatsappUpload' },
  { label: 'Campaigns running at once', key: 'activeCampaigns' },
  { label: 'Saved contact lists', key: 'lists' },
  { label: 'Saved message templates', key: 'templates' },
  { label: 'Attachment size', key: 'attachments' },
];

/** What every plan includes. */
export const INCLUDED_EVERYWHERE = [
  'Personalised messages with names and your own columns',
  'Scheduling and daily sending hours',
  'Reports for every campaign, downloadable as CSV',
  'Automatic WhatsApp STOP handling',
  'Contact lists with groups, search and templates',
  'Send again to the people who were not reached',
];
