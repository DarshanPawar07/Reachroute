// Keep policy text identical to backend/src/legal/documents.js. Checked by qa/seo.mjs.
import { SITE } from './siteConfig.js';
const env = import.meta.env;
const config = {
  legalName: SITE.operator || SITE.name,
  legalContactEmail: env.VITE_LEGAL_CONTACT_EMAIL || SITE.contactEmail,
  refundWindowDays: Number(env.VITE_REFUND_WINDOW_DAYS ?? 7),
  retentionDays: Number(env.VITE_RETENTION_DAYS ?? 90),
  auditRetentionDays: Number(env.VITE_AUDIT_RETENTION_DAYS ?? 365),
};
export const VERSIONS = { terms: '2026-12-25', privacy: '2026-12-25.1' };
export const DOC_NAMES = Object.keys(VERSIONS);
// Pages anyone can read but nobody has to accept (they are linked from Terms).
export const INFO_DOCS = { refunds: '2026-12-25' };
export const PAGE_DOCS = [...DOC_NAMES, ...Object.keys(INFO_DOCS)];

const days = (n) => (n > 0 ? `${n} days` : 'until the account is deleted');

function terms() {
  const who = config.legalName;
  return {
    title: 'Terms of Service',
    sections: [
      { heading: '1. The service', paragraphs: [
        `${who} ("we", "us") provides a tool to send WhatsApp messages to people you choose, in bulk (the "Service"). By creating an account or using the Service you agree to these Terms. If you do not agree, do not use it.`,
        'You must be at least 18 years old and able to enter into a contract.',
      ] },
      { heading: '2. Your account', paragraphs: [
        'You are responsible for everything done through your account and for keeping your password safe. Tell us at once if you think someone else has used it. Give us a real email address: we use it for security and service messages.',
      ] },
      { heading: '3. Who you may message', paragraphs: [
        "Before messaging anyone, obtain their consent for that type of WhatsApp message. Keep a record of permission and honour every opt-out, including STOP.",
        "Do not send unsolicited messages, use bought lists, impersonate anyone or use the service for fraud, harassment or illegal content.",
      ] },
      { heading: '4. WhatsApp', paragraphs: [
        "QR-based bulk sending is against WhatsApp’s terms. WhatsApp can ban your number even if recipients consent. Linking by phone code carries the same risk. Reachroute is independent of Meta.",
      ] },
      { heading: '5. Email', paragraphs: [
        'Bulk email campaigns and mailbox polling are paused. Account verification, password recovery and service notices may still use email.',
      ] },
      { heading: '6. Limits and plans', paragraphs: [
        'Each account has limits, such as messages per day, saved lists and unfinished campaigns. They depend on your plan and may be changed by us. You can see yours in the app. The free plan gives a one-time allowance of messages that is not refilled.',
      ] },
      { heading: '7. Payments and subscriptions', paragraphs: [
        "Paid plans are prepaid in Indian rupees by UPI. We match your transaction reference and amount manually before activation. Do not share a UPI PIN.",
        "Access lasts for the confirmed month or year. There is no automatic debit. If you do not pay again, free limits apply after the paid period.",
        "Check the current price before each payment. See /legal/refunds for our refund policy.",
      ] },
      { heading: '8. Your content', paragraphs: [
        'You keep all rights to the contact lists, messages and files you put into the Service. You allow us to store and process them only to run the Service for you. You promise you have the right to use them this way.',
      ] },
      { heading: '9. Suspension and ending', paragraphs: [
        'We may pause or suspend an account that breaks these Terms, causes complaints, or puts the Service or other people at risk. Your data is kept while an account is suspended. You may stop using the Service at any time; ask us to delete your account and data (see the Privacy Policy).',
      ] },
      { heading: '10. No guarantees', paragraphs: [
        'The Service is provided "as is". Delivery depends on others (WhatsApp and phone networks), so we cannot promise that a message is delivered, opened, or read, or that the Service is always available.',
      ] },
      { heading: '11. Our responsibility', paragraphs: [
        'To the extent the law allows, we are not liable for lost profit, lost business, a restricted or banned phone number or email domain, or indirect damage, and our total liability for any claim is limited to the amount you paid us in the 3 months before it. Nothing here limits liability that cannot be limited by law.',
        'You will cover our losses if a claim is made against us because of the messages you send or the people you message.',
      ] },
      { heading: '12. Changes', paragraphs: [
        'We may change these Terms. When we do, we change the version date at the top and ask you to accept the new version before you start another campaign.',
      ] },
      { heading: '13. Law and contact', paragraphs: [
        'These Terms are governed by the laws of India. Courts in India have jurisdiction, unless the law gives you the right to go elsewhere.',
        config.legalContactEmail ? `Questions and complaints: ${config.legalContactEmail}.` : 'Questions and complaints: use /contact.',
      ] },
    ],
  };
}

function privacy() {
  const who = config.legalName;
  const contact = config.legalContactEmail || 'our support team via /contact';
  return {
    title: 'Privacy Policy',
    sections: [
      { heading: '1. Who this covers', paragraphs: [
        `${who} runs the Service. This explains what information we keep, why, and what you can ask us to do. There are two kinds of people: you (the account holder), and the people you message (your "recipients").`,
      ] },
      { heading: '2. What we keep about you', paragraphs: [
        'Your email address, a scrambled form of your password (we cannot read it), when you signed up and last logged in, your plan and limits, and proof that you accepted these documents (which version, when, and from which address).',
        'Any previously saved mail server details (the password is stored encrypted), your WhatsApp connection data (kept encrypted so the link survives restarts), your subscription and invoice records (plan, amount, dates, and the billing name, address and GSTIN if you give them), and a record of important actions on your account, such as password changes and sign-in problems, with the internet address they came from. Our servers also keep short-lived technical logs.',
      ] },
      { heading: '3. What we keep about your recipients', paragraphs: [
        'The names, email addresses, phone numbers and other columns you upload, the messages you write, and what happened to each message (sent, failed, bounced, opted out, replied). WhatsApp replies you receive are stored so you can read them.',
        'For this information you decide why and how it is used; we only handle it for you, to run the Service. You are responsible for having a lawful reason to hold and use it.',
      ] },
      { heading: '4. Why we use it', paragraphs: [
        'To run your campaigns and keep the Service safe and working: signing you in, sending your messages, respecting opt-outs, limiting abuse, finding faults, and answering your questions. We do not sell your information or your recipients\' information, and we do not use it for advertising.',
      ] },
      { heading: '5. Who else sees it', paragraphs: [
        'On selected public pages we use Vercel Web Analytics and Speed Insights to measure visits and loading performance. Vercel receives technical request information, including your IP address, browser and device information, and may receive a referring site origin. We exclude signed-in visits, forms, tools and account pages from these measurements. We do not send contact lists, message content or payment details to these tools.',
        'WhatsApp handles WhatsApp messages. For account and service emails, our configured provider (Resend or an SMTP provider) receives your email address and the message content. Our hosting and database providers store the data for us. For manual UPI payments we store the transaction reference and payment status. Your bank and UPI provider process the transfer. An administrator of the Service can see account details and counts for support and safety; they cannot read your message texts, passwords or mail server passwords. We share information with authorities only when the law requires it.',
      ] },
      { heading: '6. How long we keep it', paragraphs: [
        `Message records are deleted ${days(config.retentionDays)} after they are finished. Action records (the audit log) are deleted after ${days(config.auditRetentionDays)}. Your account and lists stay until you ask us to delete them. Invoices and payment records are kept for as long as tax and accounting law requires, even if you delete your account. Backups are rotated and may hold deleted data for a short while.`,
      ] },
      { heading: '7. How we protect it', paragraphs: [
        'Passwords are hashed; mail server passwords and WhatsApp data are encrypted; connections use HTTPS; access is limited and logged. No system is perfectly safe, so we cannot promise absolute security. If we find a breach that affects you we will tell you as the law requires.',
      ] },
      { heading: '8. Your choices and rights', paragraphs: [
        `You can ask to see, correct, export or delete your information, withdraw your consent, or complain. Write to ${contact}. Recipients can opt out by replying STOP on WhatsApp; we remember that and do not message them again from that account. A recipient who wants their details removed from someone's list should also ask the account holder who sent the message.`,
      ] },
      { heading: '9. Cookies', paragraphs: [
        'We do not use advertising or tracking cookies. The app keeps your sign-in token in your browser so you stay logged in.',
      ] },
      { heading: '10. Children', paragraphs: [
        'The Service is for people aged 18 and over. We do not knowingly keep information about children as account holders.',
      ] },
      { heading: '11. Changes and contact', paragraphs: [
        'When this policy changes, we change the version date and ask you to accept the new version before you start another campaign.',
        `Contact: ${contact}.`,
      ] },
    ],
  };
}

function refunds() {
  const days = config.refundWindowDays;
  const contact = config.legalContactEmail || 'our support team via /contact';
  return {
    title: 'Refund and Cancellation Policy',
    sections: [
      { heading: '1. Cancelling', paragraphs: [
        "To stop renewal, do not pay again. There is no automatic renewal. You keep access until your confirmed period ends.",
      ] },
      { heading: '2. Refunds', paragraphs: [
        days > 0
          ? `If you are not satisfied with a new paid plan, write to ${contact} within ${days} days of your first payment and we will refund it in full, provided the plan was not used to send a large volume of messages. Renewals are not refunded automatically, but write to us within ${days} days if you were charged by mistake or did not mean to renew, and we will look at it fairly.`
          : 'Payments are not refundable once made, except where the law says otherwise or we charged you by mistake.',
        'We always refund a payment taken twice or a payment for a plan that the service could not provide.',
      ] },
      { heading: '3. Changing plans', paragraphs: [
        "A different plan starts once payment is confirmed. Contact us before changing plans if you have unused paid time.",
      ] },
      { heading: '4. The free allowance', paragraphs: [
        'The free plan costs nothing. Its message allowance is given once and is not refilled or exchanged for money.',
      ] },
      { heading: '5. How refunds are paid', paragraphs: [
        "We review the UPI transaction before returning approved refunds to the original payment source. Bank processing times vary.",
      ] },
      { heading: '6. Failed payments', paragraphs: [
        "If money was debited but your plan has not activated, contact us with your transaction reference and date before paying again.",
      ] },
      { heading: '7. Contact', paragraphs: [`Questions about a payment or a refund: ${contact}. Please include the email address of your account and the date of the payment.`] },
    ],
  };
}

export const policies = { terms, privacy, refunds };
