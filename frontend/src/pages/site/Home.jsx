import { Link } from 'react-router-dom';
import { Container, BigLink, H1, H2, Section } from '../../components/site/parts.jsx';
import { PlanCards } from '../../components/site/PlansTable.jsx';
import { PATHS } from '../../site/siteConfig.js';
import { RISK } from '../../site/content.js';

export default function Home() {
  return <>
    <section className="bg-emerald-50/60 py-12 sm:py-20">
      <Container className="grid items-center gap-10 lg:grid-cols-[1.2fr_1fr]">
        <div>
          <p className="mb-4 text-sm font-semibold uppercase tracking-widest text-emerald-800">For coaching classes and small businesses in India</p>
          <H1>Personalised WhatsApp reminders from one Excel list</H1>
          <p className="mt-5 max-w-xl text-lg leading-relaxed">Write once, add each parent’s name and due date, then schedule individual messages from your own number. Check the report before following up.</p>
          <p className="my-5 max-w-xl text-sm leading-relaxed text-amber-950">{RISK}</p>
          <div className="flex flex-wrap gap-3">
            <BigLink to="/register">Start free</BigLink>
            <BigLink to={PATHS.generator} variant="outline">Draft a fee reminder</BigLink>
          </div>
          <p className="mt-3 text-sm">50 messages total · No card required</p>
        </div>
        <aside className="min-w-0 rounded-3xl bg-[#12242d] p-6 text-white shadow-lg sm:p-9">
          <p className="text-sm font-semibold uppercase tracking-widest text-emerald-200">Example · Class 10 maths</p>
          <dl className="my-6 grid grid-cols-2 gap-4 text-sm">{[['Parent','Meena'],['Fee','₹1,500'],['Due date','10 July'],['Batch','Evening']].map(([k,v]) =>
            <div key={k}><dt className="text-stone-300">{k}</dt><dd className="text-xl font-semibold">{v}</dd></div>)}</dl>
          <div className="rounded-2xl rounded-br-none bg-emerald-100 p-5 leading-relaxed text-stone-900">Hello Meena, the evening maths batch fee of ₹1,500 is due on 10 July. Please ignore this reminder if already paid. Thank you, Asha Classes.<br /><br />Reply STOP to opt out.</div>
        </aside>
      </Container>
    </section>
    <Section label="Templates and tools">
      <H2>What do you need to send?</H2>
      <div className="mt-7 grid gap-4 sm:grid-cols-2">
        {[[PATHS.fees,'Remind parents about fees','Choose a message for before, on or after the due date.'],
          [PATHS.timetable,'Announce a timetable change','Make the new time and pickup arrangements clear.'],
          [PATHS.excel,'Send WhatsApp messages from Excel','Choose columns and rows, preview a message and check delivery.'],
          [PATHS.cleaner,'Clean a CSV phone list','Check Indian mobile formats and remove duplicate numbers locally.']].map(([to,title,copy]) =>
          <Link key={to} to={to} className="rounded-2xl border border-stone-200 p-6 hover:border-emerald-700"><strong className="text-lg text-emerald-800">{title} →</strong><p className="mt-2">{copy}</p></Link>)}
      </div>
    </Section>
    <Section tone="soft" label="Plans in rupees">
      <H2>Start with 50 messages</H2>
      <p className="my-5">Paid plans use manual UPI confirmation. No automatic renewal. <Link className="underline" to="/pricing">Compare all limits</Link></p>
      <PlanCards />
    </Section>
  </>;
}
