import { Link } from 'react-router-dom';
import { Breadcrumbs, BigLink } from '../../components/site/parts.jsx';
import { PATHS } from '../../site/siteConfig.js';
import { pageFor } from '../../site/seo.js';
import { RISK } from '../../site/content.js';
import { Generator, Cleaner } from './Tools.jsx';

const guides = {
  fees: {
    title: 'Fee reminder message to parents',
    answer: 'Mention the class, outstanding amount and exact due date. Ask parents who have already paid to ignore the message. Send each reminder privately.',
    examples: [
      ['Three days before payment', 'Hello Meena, a reminder that ₹1,500 for the July Class 10 maths batch is due on 10 July. Please use the usual UPI ID shown on your invoice. If already paid, please ignore this message. Thank you, Asha Classes. Reply STOP to opt out.'],
      ['On the due date', 'Hello Raj, the ₹900 fee for the weekend English batch is due today, 10 July. If you need the invoice again, reply here. Please ignore this if paid. Vidya Tuition. Reply STOP to opt out.'],
      ['After the due date', 'Hello Neha, our records still show ₹600 outstanding for June science classes, due 5 July. If you paid recently, please share the reference privately so we can check. Thank you, Lotus Academy. Reply STOP to opt out.'],
    ],
    caution: 'Reconcile the payment register just before sending. Exclude waived fees and check partial balances. Never post a list of outstanding fees in a group.',
    links: ['generator', 'timetable', 'excel'],
  },
  timetable: {
    title: 'Class timetable change message to parents',
    answer: 'Give the batch, date, old and new times in the first sentence. Say whether the change is for one session or continues each week. Include pickup details.',
    examples: [
      ['One class moves later', 'Dear parents, Class 8 science on 12 August moves from 4–5 pm to 5–6 pm IST for this session only. Room 2 is unchanged. Please arrange pickup at 6 pm and reply YES to confirm. Asha Classes. Reply STOP to opt out.'],
      ['A new weekly timetable', 'Dear parents, from 1 September the Saturday Class 9 maths batch will run from 9 to 10:30 am instead of 10 to 11:30 am IST. Please drop students at Gate 1 by 8:55 am. Weekday classes are unchanged. Lotus Academy. Reply STOP to opt out.'],
    ],
    caution: 'A forwarded message saying “tomorrow” can send families to the wrong class. Include the date, update the calendar and check the list for siblings in different batches. Call families who have not confirmed an urgent change.',
    links: ['fees','excel','cleaner'],
  },
  excel: {
    title: 'How to send WhatsApp messages from Excel',
    answer: 'Put one consenting contact per row, with separate name and phone columns. In a new WhatsApp campaign, upload your .xlsx file, match columns and preview the first message before scheduling.',
    steps: [
      'Format phone cells as Text before pasting. Use the country code and keep dates as readable text such as 10 July. Remove contacts who have opted out.',
      'Link your number by QR or phone code. Choose New campaign and select the worksheet. Use a header row and keep the file under 2 MB.',
      'Map the name and phone columns. Keep only fields your template needs. First 50 selects unique recipients. A row range of 45–105 covers 61 source rows before exclusions.',
      'Preview contacts. Check skipped rows, missing values and the plan limit. Test with your own number first. Confirm consent before sending.',
      'Check the report before retrying. If WhatsApp did not confirm a message, check the conversation first.',
    ],
    examples: [
      ['Example spreadsheet row', 'name = Meena · phone = 91XXXXXXXXXX · batch = Maths A · date = 10 July. Replace the masked number with the consenting parent’s number.'],
      ['Template', 'Hello {{name}}, the {{batch}} revision class starts at 4 pm on {{date}}. Please bring your workbook. Asha Classes. Reply STOP to opt out.'],
      ['What Meena receives', 'Hello Meena, the Maths A revision class starts at 4 pm on 10 July. Please bring your workbook. Asha Classes. Reply STOP to opt out.'],
    ],
    caution: 'If Excel rounded a number, recover it from the original record. Formatting cannot restore missing digits. When two children share a phone, review duplicates before deciding which message to send.',
    links: ['cleaner','fees','timetable'],
  },
  generator: {
    title: 'Fee reminder message generator',
    answer: 'Fill in the balance and due date, then copy a private WhatsApp reminder. The sample is editable and stays in this tab. No account required.',
    tool: Generator,
    caution: 'Use the remaining balance after concessions. Double-check the recipient before sharing fee details. Never ask for a PIN or OTP.',
    links: ['fees','excel'],
  },
  cleaner: {
    title: 'CSV phone number cleaner for India',
    answer: 'Choose a CSV with headers and select the mobile column. The cleaner converts Indian mobile formats to 91 plus ten digits and keeps the first row for each number. Your file stays in this browser.',
    tool: Cleaner,
    examples: [['Example', '09876543210 and +91 98765 43210 become one entry, 919876543210. A short number is excluded for review.']],
    caution: 'Formatting cannot confirm WhatsApp registration or consent. Review excluded rows, especially shared family numbers. Export Excel sheets as UTF-8 CSV first. Other countries and landlines are outside this tool’s scope.',
    links: ['excel','generator'],
  },
};

export default function Resource({ topic }) {
  const guide = guides[topic];
  const Tool = guide.tool;
  return <article className="mx-auto max-w-3xl px-5 py-10 [overflow-wrap:anywhere] sm:py-16">
    <Breadcrumbs items={pageFor(PATHS[topic]).crumbs} />
    <h1 className="text-4xl font-semibold tracking-tight sm:text-5xl">{guide.title}</h1>
    <p className="mt-5 text-lg leading-relaxed">{guide.answer}</p>
    {Tool && <Tool />}
    {guide.steps && <ol className="my-7 list-decimal space-y-4 pl-6 leading-relaxed marker:font-bold">{guide.steps.map(s => <li key={s}>{s}</li>)}</ol>}
    {guide.examples?.map(([title,example]) => <section key={title} className="mt-7">
      <h2 className="text-xl font-semibold">{title}</h2>
      <blockquote className="mt-3 rounded-r-xl border-l-4 border-emerald-600 bg-emerald-50 p-5 leading-relaxed">{example}</blockquote>
    </section>)}
    <h2 className="mt-9 text-2xl font-semibold">What can go wrong?</h2>
    <p className="my-3 leading-relaxed">{guide.caution}</p>
    <p className="rounded-xl bg-amber-50 p-4 text-sm leading-relaxed">{RISK}</p>
    <h2 className="mt-9 text-xl font-semibold">Related guides and tools</h2>
    <ul className="mb-7">{guide.links.map(k => <li key={k}><Link className="inline-flex min-h-11 items-center font-semibold text-emerald-800 underline" to={PATHS[k]}>{pageFor(PATHS[k]).name} →</Link></li>)}</ul>
    <p className="mb-3">Get 50 WhatsApp messages total with a free account.</p>
    <BigLink to="/register">Start free</BigLink>
  </article>;
}
