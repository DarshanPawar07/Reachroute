import { Link } from 'react-router-dom';
import { policies, VERSIONS, INFO_DOCS } from '../../site/policies.js';
import { PATHS } from '../../site/siteConfig.js';
import { pageFor } from '../../site/seo.js';
import { Breadcrumbs } from '../../components/site/parts.jsx';

export default function Policy({ doc }) {
  const policy = policies[doc]();
  return <article className="mx-auto max-w-3xl px-5 py-12">
    <Breadcrumbs items={pageFor(PATHS[doc]).crumbs} />
    <h1 className="text-4xl font-semibold">{policy.title}</h1>
    <p className="mt-3 text-sm">Version {VERSIONS[doc] || INFO_DOCS[doc]}</p>
    {policy.sections.map(({ heading, paragraphs }) => <section className="mt-8" key={heading}>
      <h2 className="text-xl font-semibold">{heading}</h2>
      {paragraphs.map(p => <p key={p} className="mt-3 leading-relaxed">{p}</p>)}
    </section>)}
    <Link to="/contact" className="mt-8 inline-block font-semibold underline">Contact Reachroute</Link>
  </article>;
}
