export const RISK = 'QR-based bulk sending is against WhatsApp’s terms and your number can be banned. Only contact people who consented. Respect STOP requests.';
export const PRICING_FAQ = [
  { q: 'Do the 50 free messages renew?', a: 'No. You get 50 in total. A reminder sent to 12 parents counts as 12 messages.' },
  { q: 'When does my paid plan start?', a: 'Pay the amount shown in Billing by UPI and enter the transaction reference. Access starts after manual confirmation. There is no automatic debit.' },
  { q: 'Can I use my monthly allowance in one day?', a: 'No. Pro allows up to 200 messages in 24 hours and 3,000 in 30 days. Premium allows 500 in 24 hours and 10,000 in 30 days. Hourly limits also apply.' },
  { q: 'Can my number be banned?', a: RISK },
];
export const ABOUT = {
  lead: 'Reachroute helps coaching classes and small businesses in India turn a spreadsheet into individual WhatsApp reminders, then check the results.',
  principles: [
    { title: 'Permission first', text: 'Keep a record of who asked for reminders. Someone who enrolled in a class has not automatically agreed to promotions.' },
    { title: 'Know the risk', text: RISK },
    { title: 'Check delivery', text: 'Review each result before retrying. If delivery is uncertain, check the chat first.' },
  ],
  roadmap: [{ when: 'Available', what: 'WhatsApp templates, lists, scheduling and reports. The reminder generator and phone cleaner work without a login.' },
    { when: 'Coming soon', what: 'Bulk email, Instagram and Facebook messaging are unavailable.' }],
};
