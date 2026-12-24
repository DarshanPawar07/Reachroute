import ExcelJS from 'exceljs';
import { parse } from 'csv-parse/sync';
import { assertSafeZip } from './zipGuard.js';
import { detectDelimiter, normalizeEmail, normalizePhone, MAX_COLUMNS } from './contacts.js';
import { csvLine } from './csv.js';
import { columnKey } from './template.js';
import { bad } from './http.js';

const maxRows = 50000;
const maxColumns = 256;
const clean = value => String(value ?? '').replace(/[\x00-\x1f\x7f]/g, ' ').trim();

function number(n, min, max, label) {
  if (!Number.isInteger(n) || n < min || n > max) throw bad(label + ' must be between ' + min + ' and ' + max + '.');
  return n;
}

async function readTable(buffer, filename, sheet) {
  const ext = filename.split('.').pop().toLowerCase();
  if (ext === 'xlsx') {
    assertSafeZip(buffer);
    const book = new ExcelJS.Workbook();
    await book.xlsx.load(buffer);
    const sheets = book.worksheets.map(ws => ws.name);
    const ws = book.worksheets[number(sheet, 0, sheets.length - 1, 'Sheet index')];
    if (!ws.rowCount) return { sheets, rows: [] };
    number(ws.rowCount, 1, maxRows + 1, 'Sheet length');
    number(ws.columnCount, 1, maxColumns, 'Column count');
    const rows = Array.from({ length: ws.rowCount }, () => []);
    ws.eachRow((row, r) => row.eachCell((cell, c) => {
      const value = cell.value;
      rows[r - 1][c - 1] = value instanceof Date ? value.toISOString().slice(0, 10)
        : cell.formula ? cell.result ?? '' : cell.text;
    }));
    return { sheets, rows };
  }
  if (ext === 'json') {
    const data = JSON.parse(buffer.toString('utf8').replace(/^\uFEFF/, ''));
    const items = Array.isArray(data) ? data : data?.contacts;
    if (!Array.isArray(items) || items.some(x => !x || typeof x !== 'object' || Array.isArray(x))) {
      throw bad('Use a JSON array of contact objects or a contacts array.');
    }
    number(items.length, 1, maxRows, 'Contact count');
    const headers = [...new Set(items.flatMap(Object.keys))];
    number(headers.length, 1, maxColumns, 'Column count');
    return { rows: [headers, ...items.map(x => headers.map(h =>
      Object.hasOwn(x, h) && typeof x[h] !== 'object' ? x[h] : ''))] };
  }
  if (!['csv', 'tsv', 'txt'].includes(ext)) throw bad('Save the file as .xlsx, .csv, .tsv, delimited .txt or .json.');
  if (buffer.includes(0)) throw bad('Use UTF-8 text or upload an Excel .xlsx workbook.');
  const rows = parse(buffer, {
    delimiter: ext === 'tsv' ? '\t' : detectDelimiter(buffer),
    bom: true, trim: true, relax_column_count: true, to: maxRows + 2,
  });
  return { rows };
}

const aliases = {
  name: ['name', 'full_name', 'first_name', 'fullname', 'contact_name', 'customer_name'],
  phone: ['phone', 'phone_number', 'mobile', 'mobile_number', 'number', 'contact', 'whatsapp', 'whatsapp_number', 'cell'],
  email: ['email', 'email_address', 'e_mail', 'mail', 'email_id'],
};

export async function contactImport(file, kind, options, limit, country = 'IN') {
  if (!file || !['email', 'whatsapp'].includes(kind) || !options || typeof options !== 'object') throw bad('Choose a channel and a contacts file.');
  const target = kind === 'email' ? 'email' : 'phone';
  const { sheet = 0, header = 1 } = options;
  let table;
  try {
    table = await readTable(file.buffer, file.originalname, sheet);
  } catch (err) {
    if (err.status) throw err;
    throw bad('Could not read the file. Check the format, delimiters and quotes, or save it as .xlsx.');
  }
  const { rows, sheets = [] } = table;
  if (!sheets.length && sheet !== 0) throw bad('This file has no additional sheets.');
  if (rows.length > maxRows + 1) throw bad('Use at most 50,000 data rows per file.');
  if (sheets.length > 1 && rows.length < 2) return { sheets, last: rows.length, columns: [], limit };
  if (rows.length < 2) throw bad('Include a header and at least one contact.');
  number(header, 1, rows.length - 1, 'Header row');
  const width = rows.slice(header - 1).reduce((n, row) => Math.max(n, row.length), 0);
  number(width, 1, maxColumns, 'Column count');
  const used = new Set(['name', 'first_name', target, 'fullname', 'contact', 'mobile', 'number', 'whatsapp', 'mail', 'constructor', 'prototype']);
  const columns = Array.from({ length: width }, (_, i) => {
    const title = clean(rows[header - 1][i]).slice(0, 100) || 'Column ' + (i + 1);
    const raw = columnKey(title);
    const base = (raw || 'column_' + (i + 1)).slice(0, 32);
    let key = base;
    for (let n = 2; used.has(key); n++) key = base + '_' + n;
    used.add(key);
    return { title, key, raw };
  });
  const guess = field => {
    const matches = columns.flatMap((c, i) => aliases[field].includes(c.raw) ? [i] : []);
    // Do not silently send to one of several plausible address columns.
    if (field === target && matches.length !== 1) return -1;
    return matches[0] ?? -1;
  };
  if (!options.mapping) return { sheets, columns, last: rows.length, limit, name: guess('name'), destination: guess(target) };

  const { name = -1, destination, extras = [] } = options.mapping;
  number(name, -1, width - 1, 'Name column');
  number(destination, 0, width - 1, 'Recipient column');
  if (!Array.isArray(extras) || extras.length > MAX_COLUMNS) throw bad('Keep up to 20 extra columns.');
  extras.forEach(i => number(i, 0, width - 1, 'Extra column'));
  if (new Set([name, destination, ...extras]).size !== extras.length + 2) throw bad('Choose different columns for each field.');
  const { mode, start, end, count } = options;
  if (!['first', 'range', 'all'].includes(mode)) throw bad('Choose which rows to include.');
  const from = mode === 'range' ? number(start, header + 1, rows.length, 'First row') : header + 1;
  const to = mode === 'range' ? number(end, from, rows.length, 'Last row') : rows.length;
  const wanted = mode === 'first' ? number(count, 1, limit, 'Recipient count') : Infinity;
  const headers = ['name', target, ...extras.map(i => columns[i].key)];
  const seen = new Set();
  const preview = [], skipped = [];
  let invalid = 0, duplicates = 0, truncated = 0;
  let csv = '\uFEFF' + csvLine(headers);
  for (let r = from; r <= to && seen.size < wanted; r++) {
    const row = rows[r - 1];
    const raw = String(row[destination] ?? '').trim().replace(/^'(?=\+\d+$)/, '');
    const value = target === 'email' ? normalizeEmail(raw) :
      /^\+?[\d ().-]+$/.test(raw) ? normalizePhone(raw, country) : null;
    if (!value || seen.has(value)) {
      if (value) duplicates++; else invalid++;
      if (skipped.length < 12) skipped.push(r);
      continue;
    }
    seen.add(value);
    if (seen.size > limit) throw bad('Your limit is ' + limit + ' contacts. Select fewer rows or use First recipients.');
    const field = (i, size) => {
      const s = clean(row[i]);
      if (s.length > size) truncated++;
      return s.slice(0, size);
    };
    const recipient = target === 'phone' && value.length <= 10 ? '+' + value : value;
    const cells = [field(name, 100), recipient, ...extras.map(i => field(i, 200))];
    if (preview.length < 5) preview.push({ row: r, cells });
    csv += csvLine(cells);
    if (csv.length > 2097152) throw bad('CSV exceeds 2 MB. Choose fewer rows or columns.');
  }
  if (Buffer.byteLength(csv) > 2097152) throw bad('CSV exceeds 2 MB. Choose fewer rows or columns.');
  return { headers, csv, preview, skipped, invalid, duplicates, truncated, total: seen.size };
}
