import { Link } from 'react-router-dom';
import { Breadcrumbs, Container, H1, H2, BigLink } from '../../components/site/parts.jsx';
import { pageFor } from '../../site/seo.js';
import { PATHS } from '../../site/siteConfig.js';
import { RISK } from '../../site/content.js';

export default function Features({ channel }) {
  const page = pageFor(PATHS[channel || 'features']);
  const setup = channel === 'whatsapp';
  const steps = setup ? [
    ['Link your phone', 'Open WhatsApp in Reachroute. On desktop, use Linked devices on your phone to scan the displayed QR code. On the same phone, choose the linking code option and enter the code in WhatsApp. Never share a linking code.'],
    ['Check the linked number', 'Confirm that the right business number is connected. Test with your own number before selecting a saved list.'],
    ['Confirm the outcome', 'Check the chat for the message. If a file uploaded but delivery is unclear, verify it before retrying. Disconnect unused sessions in Linked devices.'],
  ] : [
    ['Organise a batch', 'Import a spreadsheet and choose the phone and name columns. Save separate lists for weekend and weekday classes.'],
    ['Reuse a template', 'Save a reminder with {{name}} and your own columns. Preview one row to check that the amounts and dates match.'],
    ['Schedule a reminder', 'Choose a start time and sending hours. Scheduled sends need a connected number and an awake server. Allow time for daily and hourly limits.'],
    ['Follow up from the report', 'Review failures and export the report. Check unconfirmed messages in the chat before retrying. STOP replies exclude recipients from later campaigns.'],
  ];
  return <Container className="py-12">
    <Breadcrumbs items={page.crumbs} />
    <H1>{page.noindex ? page.name + ' messaging is coming soon' : setup ? 'Link your WhatsApp number to Reachroute' : 'From a contact list to a WhatsApp delivery report'}</H1>
    {page.noindex ? <p className="my-6">This channel is unavailable. <Link to="/features" className="underline">See current features</Link></p> : <>
      <p className="my-6 max-w-2xl rounded-xl bg-amber-50 p-4">{RISK}</p>
      <div className="grid max-w-3xl gap-7">{steps.map(([title,copy]) => <div key={title}><H2>{title}</H2><p className="mt-2 leading-relaxed">{copy}</p></div>)}</div>
      <div className="mt-10 flex flex-wrap gap-3"><BigLink to={setup ? PATHS.excel : PATHS.whatsapp} variant="outline">{setup ? 'Import a spreadsheet' : 'How linking works'}</BigLink><BigLink to="/register">Start free</BigLink></div>
    </>}
  </Container>;
}
