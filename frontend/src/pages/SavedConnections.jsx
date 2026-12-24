import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { askConfirm } from '../components/ConfirmDialog.jsx';
import { Alert, Button, Card, LinkButton, PageHeader } from '../components/ui.jsx';

function Connection({ label, url }) {
  const [settings, setSettings] = useState(undefined);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    api(url).then(r => setSettings(r.settings || null)).catch(e => setError(e.message));
  }, [url]);

  async function remove() {
    if (!await askConfirm('This removes saved credentials. Your campaign reports will stay available.', {
      title: 'Remove ' + label + '?', confirmLabel: 'Remove', danger: true,
    })) return;
    setBusy(true);
    setError('');
    try {
      await api(url, { method: 'DELETE' });
      setSettings(null);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="space-y-3">
      <h2 className="text-lg font-semibold">{label}</h2>
      {error && <Alert>{error}</Alert>}
      {settings === undefined && !error && <p>Loading…</p>}
      {settings === null && <p>No saved connection.</p>}
      {settings && <>
        <p className="break-all">{settings.host}</p>
        <Button variant="danger" disabled={busy} onClick={remove}>Remove {label}</Button>
      </>}
    </Card>
  );
}

export default function SavedConnections() {
  return (
    <>
      <PageHeader title="Saved connections"
        subtitle="Bulk email and inbox checks are paused. You can remove stored credentials at any time."
        actions={<LinkButton to="/email" variant="secondary">Email history</LinkButton>} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Connection label="Outgoing mail" url="/api/email/settings" />
        <Connection label="Incoming mail" url="/api/email/imap" />
      </div>
    </>
  );
}
