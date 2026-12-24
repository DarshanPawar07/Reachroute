import { useEffect, useRef, useState } from 'react';
import { api } from '../api.js';
import { Alert, Button, Field, Input, Select } from './ui.jsx';

export default function ContactImport({ kind, onFile, purpose = 'campaign', disabled }) {
  const [source, setSource] = useState(null);
  const [info, setInfo] = useState(null);
  const [settings, setSettings] = useState({});
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const version = useRef(0);
  const label = kind === 'email' ? 'Email' : 'Phone';
  const { sheet = 0, header = 1, mode, mapping } = settings;
  useEffect(() => () => { version.current++; }, []);

  function reset() {
    version.current++;
    onFile(null);
    setResult(null);
    setError('');
    setBusy(false);
  }

  function change(patch) {
    reset();
    setSettings({ ...settings, ...patch });
  }

  async function request(file, options) {
    reset();
    const current = version.current;
    const inspect = !options.mapping;
    if (inspect) {
      setInfo(null);
      setSettings(options);
    }
    if (!file) return;
    if (file.size > 2097152) return setError('Choose a file up to 2 MB.');
    setBusy(true);
    try {
      const form = new FormData();
      form.append('file', file);
      form.append('kind', kind);
      form.append('purpose', purpose);
      form.append('options', JSON.stringify(options));
      const data = await api('/api/lists/import', { method: 'POST', form });
      if (current !== version.current) return;
      if (inspect) {
        setInfo(data);
        const { destination, name, columns, last, limit } = data;
        const extras = columns.map((_, i) => i).filter(i => i !== name && i !== destination);
        setSettings({ ...options, mode: 'all', count: Math.min(50, limit, last - options.header),
          start: options.header + 1, end: last,
          mapping: { destination, name, extras: extras.length <= 20 ? extras : [] } });
      } else {
        setResult(data);
        if (data.total) onFile(new File([data.csv], kind + '-contacts.csv', { type: 'text/csv', lastModified: 0 }));
      }
    } catch (err) {
      if (version.current === current) setError(err.message);
    } finally {
      if (version.current === current) setBusy(false);
    }
  }

  function mapColumn(field, value) {
    const next = { ...mapping, [field]: Number(value) };
    next.extras = next.extras.filter(i => i !== next.destination && i !== next.name);
    change({ mapping: next });
  }

  function download() {
    const url = URL.createObjectURL(new Blob([result.csv], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = kind + '-contacts.csv';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }

  const numeric = (field, title, min, max) => (
    <Field label={title}>
      <Input type="number" inputMode="numeric" min={min} max={max} value={settings[field]}
        onChange={e => change({ [field]: e.target.value === '' ? '' : Number(e.target.value) })} />
    </Field>
  );
  const choose = (field, title) => (
    <Field label={title}>
      <Select value={mapping[field]} onChange={e => mapColumn(field, e.target.value)}>
        <option value={-1}>{field === 'name' ? 'No name' : 'Choose a column'}</option>
        {info.columns.map((col, i) => <option key={i} value={i}>{i + 1}. {col.title}</option>)}
      </Select>
    </Field>
  );

  return (
    <fieldset disabled={disabled} className="min-w-0 space-y-3 text-sm">
      <Field label="Contacts file" hint="Excel (.xlsx), CSV, TSV, delimited TXT or JSON · up to 2 MB. Use a header row with column names.">
        <input className="block w-full" type="file" accept=".xlsx,.csv,.tsv,.txt,.json" onChange={e => {
          const file = e.target.files[0];
          setSource(file);
          request(file, { sheet: 0, header: 1 });
        }} />
      </Field>
      {error && <Alert>{error}</Alert>}
      {source && !info && !busy && <Button variant="secondary" onClick={() => request(source, { sheet: 0, header: 1 })}>Read file again</Button>}
      {info && <div className="space-y-4 rounded-xl border border-stone-200 bg-stone-50 p-3 sm:p-4">
        {info.sheets.length > 1 && <Field label="Worksheet">
          <Select value={sheet} onChange={e => request(source, { sheet: Number(e.target.value), header: 1 })}>
            {info.sheets.map((s, i) => <option key={i} value={i}>{s}</option>)}
          </Select>
        </Field>}
        {!info.columns.length ? <p>Choose a worksheet with a header and contacts.</p> : <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <strong>{info.last - header} data rows · {info.columns.length} columns</strong>
            <label>Header row <select className="rounded-lg border border-stone-300 bg-white px-2" value={header}
              onChange={e => request(source, { sheet, header: Number(e.target.value) })}>
              {Array.from({ length: Math.min(100, info.last - 1) }, (_, i) => <option key={i}>{i + 1}</option>)}
            </select></label>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {choose('destination', label + ' column')}
            {choose('name', 'Name column (optional)')}
          </div>
          <details className="rounded-lg border border-stone-200 bg-white px-3">
            <summary className="cursor-pointer py-3 font-medium">Extra columns to keep ({mapping.extras.length}/20)</summary>
            <button type="button" className="text-emerald-800 underline" onClick={() => change({ mapping: { ...mapping, extras: [] } })}>Clear extras</button>
            <div className="grid max-h-64 gap-x-3 overflow-auto pb-2 sm:grid-cols-2">
              {info.columns.map((col, i) => i === mapping.name || i === mapping.destination ? null :
                <label key={i} className="flex items-center gap-2">
                  <input type="checkbox" className="shrink-0" checked={mapping.extras.includes(i)}
                    disabled={!mapping.extras.includes(i) && mapping.extras.length >= 20}
                    onChange={e => change({ mapping: { ...mapping, extras: e.target.checked
                      ? [...mapping.extras, i].sort((a,b) => a-b) : mapping.extras.filter(j => j !== i) } })} />
                  <span>{i + 1}. {col.title} <small className="block text-stone-500">{'{{' + col.key + '}}'}</small></span>
                </label>)}
            </div>
          </details>
          <Field label="Which contacts?" hint={'Up to ' + info.limit + ' recipients. Invalid and duplicate contacts are skipped.'}>
            <Select value={mode} onChange={e => change({ mode: e.target.value })}>
              <option value="all">All rows</option>
              <option value="first">First recipients</option>
              <option value="range">Specific row range</option>
            </Select>
          </Field>
          <div className="flex flex-wrap gap-2">
            {info.limit >= 50 && <Button variant="secondary" onClick={() => change({ mode: 'first', count: 50 })}>First 50</Button>}
            <Button variant="secondary" onClick={() => change({ mode: 'range' })}>Choose a range</Button>
          </div>
          {mode === 'first' && numeric('count', 'Number of unique recipients', 1, info.limit)}
          {mode === 'range' && <div>
            <div className="grid grid-cols-2 gap-3">
              {numeric('start', 'From row', header + 1, info.last)}
              {numeric('end', 'Through row', header + 1, info.last)}
            </div>
            <p className="mt-2 text-xs text-stone-600">Both endpoints included. Header is row {header}. Rows 45–105 select 61 rows. JSON uses a virtual header on row 1.</p>
          </div>}
          {mapping.destination < 0 ? <p role="alert">Choose the {label.toLowerCase()} column above.</p> :
            mapping.destination === mapping.name ? <p role="alert">Use different columns for the name and recipient.</p> :
            <Button variant="secondary" disabled={busy} onClick={() => request(source, settings)}>Preview contacts</Button>}
        </>}
      </div>}
      {info && !busy && !result && !error && <p className="text-xs text-stone-600">Preview the selection to enable import and CSV download. Previewing sends no messages.</p>}
      {busy && <p role="status">Reading contacts…</p>}
      {result && <div className="space-y-2 rounded-xl bg-emerald-50 p-3">
        <p role="status" className="font-semibold">{result.total} unique {result.total === 1 ? 'recipient' : 'recipients'} · {result.invalid} invalid · {result.duplicates} duplicates</p>
        {!!result.skipped.length && <p>Skipped rows (first 12): {result.skipped.join(', ')}</p>}
        {!!result.truncated && <p>{result.truncated} long values shortened to fit the contact fields.</p>}
        {result.total > 0 ? <>
          <p>Showing {result.preview.length} of {result.total}. Sending limits and opt-outs still apply.</p>
          <div className="space-y-2 sm:hidden">
            {result.preview.map(row => <details key={row.row} className="rounded-lg bg-white px-3">
              <summary className="cursor-pointer py-3">Row {row.row} · {row.cells[1]}</summary>
              <dl className="space-y-1 pb-3">{row.cells.map((v, i) => <div key={i} className="grid grid-cols-3 gap-2">
                <dt className="text-stone-500">{result.headers[i]}</dt><dd className="col-span-2">{v || '—'}</dd>
              </div>)}</dl>
            </details>)}
          </div>
          <div className="hidden overflow-x-auto rounded-lg border border-emerald-100 bg-white sm:block">
            <table className="w-full text-left text-xs">
              <thead><tr>{['Row', ...result.headers].map(h => <th key={h} className="whitespace-nowrap p-2">{h}</th>)}</tr></thead>
              <tbody>{result.preview.map(row => <tr className="border-t border-stone-100" key={row.row}>
                {[row.row, ...row.cells].map((v, i) => <td key={i} className="whitespace-nowrap p-2">{v}</td>)}
              </tr>)}</tbody>
            </table>
          </div>
          <Button variant="secondary" onClick={download}>Download CSV</Button>
        </> : <p>Check your column and row selection.</p>}
      </div>}
    </fieldset>
  );
}
