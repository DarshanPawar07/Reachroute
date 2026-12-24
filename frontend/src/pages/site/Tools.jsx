import { useRef, useState } from 'react';

const panel = 'my-7 rounded-2xl border border-emerald-200 bg-white p-5 shadow-sm';
const field = 'mt-1 block min-h-11 w-full min-w-0 rounded-lg border border-stone-400 bg-white px-3 py-2 text-base font-normal';
const action = 'min-h-11 rounded-xl bg-stone-900 px-5 py-3 font-semibold text-white disabled:opacity-50';

export function Generator() {
  const [form, set] = useState({ parent: 'Meena', batch: 'Class 10 maths', fee: '1500', date: '10 July', sender: 'Asha Classes' });
  const [note, status] = useState('');
  const preview = useRef(null);
  const valid = Object.values(form).every(v => v.trim()) && /^\d{1,8}(\.\d{1,2})?$/.test(form.fee) && Number(form.fee) > 0;
  const message = valid ? 'Hello ' + form.parent.trim() + ', a reminder that ₹' + Number(form.fee).toLocaleString('en-IN') + ' for ' + form.batch.trim() + ' is due on ' + form.date.trim() + '. Please ignore this message if already paid. Thank you, ' + form.sender.trim() + '. Reply STOP to opt out.' : '';
  async function copy() {
    try {
      await navigator.clipboard.writeText(message);
      status('Copied. Check the recipient before sharing.');
    } catch {
      preview.current.select();
      status('Message selected. Use Copy on your device.');
    }
  }
  return <section className={panel}>
    <div className="grid gap-4 sm:grid-cols-2">
      {Object.entries({ parent: 'Parent name', batch: 'Class or batch', fee: 'Amount due (₹)', date: 'Due date', sender: 'Centre name' }).map(([key,label]) =>
        <label key={key} className="min-w-0 font-semibold">{label}<input className={field} maxLength={80} inputMode={key === 'fee' ? 'decimal' : 'text'} value={form[key]} onChange={e => {set({...form,[key]:e.target.value}); status('');}} /></label>)}
    </div>
    <label className="my-5 block font-semibold">Your message<textarea readOnly ref={preview} rows={6} className={field} value={message} /></label>
    <button className={action} disabled={!valid} onClick={copy}>Copy message</button>
    <p role="status" className="mt-2">{valid ? note : 'Fill in all fields and enter a positive amount without commas.'}</p>
  </section>;
}

function normalise(value) {
  const raw = value.trim().replace(/[ ()-]/g, '');
  const match = raw.match(/^(?:\+?91|0091|0)?([6-9]\d{9})$/);
  return match ? '91' + match[1] : null;
}

export function Cleaner() {
  const [data, set] = useState(null);
  const [column, choose] = useState(0);
  const [error, report] = useState('');
  const request = useRef(0);
  async function load(file) {
    const version = ++request.current;
    set(null);
    report('');
    if (!file) return;
    if (file.size > 2097152) return report('Please use a CSV under 2 MB.');
    try {
      const { default: Papa } = await import('papaparse');
      const text = await file.text();
      if (version !== request.current) return;
      const parsed = Papa.parse(text, { delimiter: ',', skipEmptyLines: 'greedy', preview: 10002 });
      const [headers, ...rows] = parsed.data;
      if (rows.length > 10000) return report('Split the file into batches of up to 10,000 contacts.');
      if (parsed.errors.length || !rows.length || headers.length > 100 || headers.some(h => !h.trim()) ||
          new Set(headers.map(h => h.trim().toLowerCase())).size !== headers.length || rows.some(r => r.length !== headers.length)) {
        return report('Use a comma-separated CSV with unique column headings and equal columns on each row.');
      }
      choose(Math.max(0,headers.findIndex(h => /phone|mobile|whatsapp/i.test(h))));
      set({ headers, rows, Papa });
    } catch {
      if (version === request.current) report('Cannot read this file. Try exporting a UTF-8 CSV.');
    }
  }
  const seen = new Set(), clean = [], invalid = [], duplicates = [];
  data?.rows.forEach((row,i) => {
    const phone = normalise(row[column]);
    if (!phone) return invalid.push(i+2);
    if (seen.has(phone)) return duplicates.push(i+2);
    seen.add(phone);
    clean.push(row.map((v,j) => j === column ? phone : v));
  });
  function save() {
    const csv = data.Papa.unparse([data.headers,...clean], { escapeFormulae: /^[\s\u0000-\u001f]*[=+@-]|^[\t\r]/ });
    const url = URL.createObjectURL(new Blob(['\uFEFF',csv],{type:'text/csv;charset=utf-8'}));
    const a = document.createElement('a');
    a.href=url;
    a.download='clean-contacts.csv';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }
  return <section className={panel}>
    <label className="block font-semibold">CSV file with headings<input type="file" accept=".csv,text/csv" className={field} onChange={e => load(e.target.files[0])} /></label>
    <p className="mt-2 text-sm">Up to 2 MB, 100 columns and 10,000 contacts. Other columns are kept. Spreadsheet formulas export as text.</p>
    {error && <p role="alert" className="mt-4 text-red-800">{error}</p>}
    {data && <>
      <label className="my-4 block font-semibold">Phone column<select className={field} value={column} onChange={e => choose(Number(e.target.value))}>{data.headers.map((h,i) => <option value={i} key={i}>{h}</option>)}</select></label>
      <div className="my-4 space-y-2" role="status">
        <strong>{clean.length} unique · {invalid.length} invalid · {duplicates.length} duplicates</strong>
        {[['Invalid',invalid],['Duplicate',duplicates]].map(([title,rows]) => rows.length ? <p key={title}>{title} records including header, ignoring blank lines (first 12) — {rows.slice(0,12).join(', ')}</p> : null)}
      </div>
      <button disabled={!clean.length} className={action} onClick={save}>Download cleaned CSV</button>
    </>}
  </section>;
}
