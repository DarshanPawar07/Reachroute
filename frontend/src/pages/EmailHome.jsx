import CampaignTable from '../components/CampaignTable.jsx';
import { LinkButton, PageHeader } from '../components/ui.jsx';

export default function EmailHome() {
  return (
    <>
      <PageHeader
        title="Email history"
        subtitle="Bulk email is paused on all plans. You can still review campaigns, export reports and cancel pending work."
        actions={<LinkButton to="/email/settings" variant="secondary">Saved connections</LinkButton>}
      />
      <CampaignTable kind="email" />
    </>
  );
}
