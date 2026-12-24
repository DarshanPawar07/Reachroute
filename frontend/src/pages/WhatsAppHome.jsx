import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../api.js';
import CampaignTable from '../components/CampaignTable.jsx';
import RestrictionPanel from '../components/RestrictionPanel.jsx';
import RepliesLink from '../components/RepliesLink.jsx';
import AllowanceBanner from '../components/AllowanceBanner.jsx';
import { Alert, Badge, Button, Card, Input, LinkButton, PageHeader } from '../components/ui.jsx';
import { askConfirm } from '../components/ConfirmDialog.jsx';

export default function WhatsAppHome() {
  const [conn, setConn] = useState({ status: 'checking' });
  const [method, setMethod] = useState(() => window.matchMedia('(max-width: 767px), (pointer: coarse)').matches ? 'phone' : 'qr');
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [statusError, setStatusError] = useState('');
  const [hidden, setHidden] = useState(false);
  const version = useRef(0);
  const polling = useRef(false);
  const connected = conn.status === 'connected';
  const linking = ['connecting', 'qr'].includes(conn.status);

  const update = useCallback(next => {
    version.current++;
    setConn(next);
    setStatusError('');
    // A temporary reconnect must not reset the one-minute display timer.
    if (!['qr', 'connecting'].includes(next.status)) {
      setCode('');
      setHidden(false);
    }
    if (next.status === 'connected') {
      setError('');
      setPhone('');
    }
  }, []);

  const poll = useCallback(async () => {
    if (polling.current) return;
    polling.current = true;
    const current = version.current;
    try {
      const next = await api('/api/whatsapp/status');
      if (version.current === current) update(next);
    } catch (e) {
      if (version.current === current) setStatusError(e.message);
    } finally {
      polling.current = false;
    }
  }, [update]);

  useEffect(() => { poll(); }, [poll]);
  useEffect(() => {
    if (busy) return;
    const refresh = () => { if (!document.hidden) poll(); };
    const timer = linking ? setInterval(refresh, 2500) : null;
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('pageshow', refresh);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
      window.removeEventListener('pageshow', refresh);
    };
  }, [busy, linking, poll]);

  useEffect(() => {
    if (!code) return;
    const timer = setTimeout(() => { setCode(''); setHidden(true); }, 60000);
    return () => clearTimeout(timer);
  }, [code]);

  const act = async action => {
    if (busy) return;
    if (action === 'disconnect' && !await askConfirm(connected
      ? 'Disconnect this WhatsApp account? Running campaigns will pause.'
      : 'Cancel linking? If WhatsApp just connected, this will disconnect it.')) return;
    const current = ++version.current;
    setBusy(true);
    setError('');
    setCode('');
    setHidden(false);
    try {
      const result = await api('/api/whatsapp/' + action, {
        method: 'POST', body: action === 'pair-code' ? { phone: phone.trim() } : undefined,
      });
      if (current !== version.current) return;
      if (action === 'pair-code') {
        update({ status: 'qr' });
        setCode(result.code);
      } else update(result);
    } catch (e) {
      setError(e.message);
      await poll();
    } finally {
      setBusy(false);
    }
  };

  const choose = next => {
    setMethod(next);
    setError('');
    setHidden(false);
    if (next === 'qr' && linking) poll();
  };

  return (
    <>
      <PageHeader title="WhatsApp" subtitle={connected ? 'Your number is ready to send campaigns.' : 'Link WhatsApp to send from your own number.'}
        actions={<><RepliesLink base="/whatsapp" />{connected && <LinkButton to="/whatsapp/new" variant="accent">New campaign</LinkButton>}</>} />

      <div className="space-y-4">
        <RestrictionPanel connStatus={conn.status} onConnection={update} />
        <Card className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-semibold">{connected ? 'Your connection' : 'Link your account'}</h2>
            <span role="status">{conn.status === 'checking' ? 'Checking…' :
              linking && method === 'phone' ? 'Waiting for WhatsApp' : <Badge status={conn.status} />}</span>
          </div>
          {conn.status === 'closed' && conn.detail && !error && <Alert>{conn.detail}</Alert>}
          {statusError && <Alert>{statusError} <button className="font-semibold underline" onClick={poll}>Check again</button></Alert>}
          {error && <div role="alert"><Alert>{error}</Alert></div>}
          {connected ? (
            <Button variant="danger" onClick={() => act('disconnect')} disabled={busy}>Disconnect</Button>
          ) : conn.status !== 'checking' && (
            <>
              <div role="group" aria-label="Linking method" className="grid grid-cols-2 rounded-xl bg-stone-100 p-1">
                {['phone', 'qr'].map(key => (
                  <button key={key} type="button" aria-pressed={method === key} disabled={busy} onClick={() => choose(key)}
                    className={'min-h-11 rounded-lg px-2 text-sm font-semibold ' + (method === key ? 'bg-white text-emerald-800 shadow-sm' : 'text-stone-600')}>
                    {key === 'phone' ? 'Phone number' : 'QR code'}
                  </button>
                ))}
              </div>
              {method === 'phone' ? (
                <div className="space-y-4">
                  {code ? (
                    <div className="rounded-xl bg-emerald-50 p-4 text-center" aria-live="polite">
                      <p className="text-sm font-medium text-emerald-800">Your linking code</p>
                      <output className="my-2 block select-all whitespace-nowrap font-mono text-2xl font-bold tracking-wider text-emerald-900 sm:text-3xl" dir="ltr">
                        {code.slice(0, 4)} {code.slice(4)}
                      </output>
                      {conn.status === 'connecting' && <p role="status" className="mb-2 text-sm">Reconnecting… If WhatsApp rejects this code, request a new one.</p>}
                      <p className="text-xs text-stone-700">Enter this only in your own WhatsApp. Never share it.</p>
                      <button className="mt-2 min-h-11 text-sm font-semibold underline" onClick={() => setCode('')}>Change number or request another code</button>
                    </div>
                  ) : (
                    <form className="space-y-3" onSubmit={e => { e.preventDefault(); act('pair-code'); }}>
                      <p className="text-sm text-stone-600">Using this phone? Get a code here, then enter it in WhatsApp on the same phone.</p>
                      {hidden && <Alert kind="info">Code hidden after one minute. Check your connection or request a new code.</Alert>}
                      <label className="block">
                        <span className="mb-1.5 block text-sm font-semibold">WhatsApp number with country code</span>
                        <Input type="tel" autoComplete="tel" inputMode="tel" required maxLength={30} dir="ltr" placeholder="+91 98765 43210"
                          value={phone} disabled={busy} onChange={e => { setPhone(e.target.value); setError(''); }} />
                      </label>
                      <Button type="submit" variant="accent" className="w-full sm:w-auto" disabled={busy || !phone.trim()}>
                        {busy ? 'Please wait…' : 'Get linking code'}
                      </Button>
                    </form>
                  )}
                  <ol className="list-decimal space-y-2 pl-5 text-sm leading-relaxed text-stone-700">
                    <li>Open WhatsApp. On Android tap <strong>⋮</strong>. On iPhone tap <strong>Settings</strong>.</li>
                    <li>Choose <strong>Linked devices</strong>, then <strong>Link a device</strong>.</li>
                    <li>Tap <strong>Link with phone number instead</strong> and enter the code shown here.</li>
                    <li>Return to this tab to see your connection.</li>
                  </ol>
                </div>
              ) : (
                <div className="space-y-3">
                  <p className="text-sm text-stone-600">Scan from a second device. If WhatsApp is on this phone, choose Phone number above.</p>
                  {conn.qr ? (
                    <div className="flex flex-col items-center gap-4 sm:flex-row">
                      <img src={conn.qr} alt="WhatsApp link QR code" className="aspect-square w-64 max-w-full shrink-0 rounded-xl border border-stone-200 p-2" />
                      <p className="text-sm">In WhatsApp, open <strong>⋮</strong> on Android or <strong>Settings</strong> on iPhone. Choose <strong>Linked devices → Link a device</strong> and scan this code.</p>
                    </div>
                  ) : linking ? <p role="status">Preparing QR code…</p> :
                    <Button variant="accent" onClick={() => act('connect')} disabled={busy}>{busy ? 'Connecting…' : 'Show QR code'}</Button>}
                </div>
              )}
              {linking && <div className="flex flex-wrap gap-2">
                <Button variant="secondary" disabled={busy} onClick={poll}>Check connection</Button>
                <Button variant="secondary" disabled={busy} onClick={() => act('disconnect')}>Cancel linking</Button>
              </div>}
            </>
          )}
        </Card>
        <AllowanceBanner channel="whatsapp" />
        <Alert kind="warn">QR-based bulk sending violates WhatsApp’s terms and your number can be banned. Message only recipients who consented. Honour STOP requests.</Alert>
        <CampaignTable kind="whatsapp" />
      </div>
    </>
  );
}
