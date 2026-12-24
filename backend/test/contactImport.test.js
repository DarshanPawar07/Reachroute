import test from 'node:test';
import assert from 'node:assert/strict';
import ExcelJS from 'exceljs';
import { contactImport } from '../src/utils/contactImport.js';
import { parseContacts, parseEmailContacts } from '../src/utils/contacts.js';

const file = (text, ext = 'csv') => ({ buffer: Buffer.from(text), originalname: 'people.' + ext });
const mapping = { name: 0, destination: 1, extras: [2] };

test('Excel sheet, custom headers, exact inclusive row range and chosen columns round trip to email', async () => {
  const wb = new ExcelJS.Workbook();
  wb.addWorksheet('Notes');
  const ws = wb.addWorksheet('People');
  ws.addRow(['Report']);
  ws.addRow(['Customer', 'Work address', 'Home city', 'Do not keep']);
  for (let n = 3; n <= 110; n++) ws.addRow(['Name ' + n, 'p' + n + '@example.org', 'Pune, India', 'omitted']);
  const x = file(await wb.xlsx.writeBuffer(), 'xlsx');
  assert.deepEqual((await contactImport(x, 'email', {}, 65)).sheets, ['Notes', 'People']);
  const opts = { sheet: 1, header: 2 };
  const info = await contactImport(x, 'email', opts, 65);
  assert.equal(info.last, 110);
  const result = await contactImport(x, 'email', { ...opts, mapping, mode: 'range', start: 45, end: 105 }, 65);
  assert.equal(result.total, 61);
  assert.equal(result.preview[0].row, 45);
  assert.ok(!result.csv.includes('omitted'));
  const parsed = await parseEmailContacts(Buffer.from(result.csv), 'contacts.csv');
  assert.equal(parsed.contacts.length, 61);
  assert.equal(parsed.contacts[0].email, 'p45@example.org');
  assert.equal(parsed.contacts.at(-1).email, 'p105@example.org');
  assert.deepEqual(parsed.contacts[0].fields, { home_city: 'Pune, India' });
});

test('first 50 counts valid distinct recipients and stops before the next one', async () => {
  const rows = ['Name;Email address;City', 'A;bad;X', 'A;one@example.org;X', 'B;ONE@example.org;Y'];
  for (let n = 1; n <= 100; n++) rows.push('C;' + n + '@example.org;Delhi');
  const input = file(rows.join('\n'));
  const result = await contactImport(input, 'email', { mode: 'first', count: 50, mapping }, 50);
  assert.deepEqual([result.total, result.invalid, result.duplicates], [50, 1, 1]);
  assert.deepEqual(result.skipped, [2, 4]);
  assert.match(result.csv, /49@example.org/);
  assert.doesNotMatch(result.csv, /50@example.org/);
  await assert.rejects(contactImport(input, 'email', { mode: 'all', mapping }, 50), /limit/);
});

test('WhatsApp imports TSV, preserves blank row offsets and deduplicates formatted phone numbers', async () => {
  const input = file('Customer\tMobile\tCity\nBad\t9876543210\tSkip\n\nRavi\t+91 98765 43210\tDelhi\nSam\t9876543210\tMumbai', 'tsv');
  const result = await contactImport(input, 'whatsapp', { mode: 'range', start: 3, end: 5, mapping }, 2);
  assert.equal(result.preview[0].row, 4);
  assert.equal(result.duplicates, 1);
  assert.equal(result.invalid, 1);
  const parsed = await parseContacts(Buffer.from(result.csv), 'contacts.csv');
  assert.deepEqual(parsed.contacts, [{ name: 'Ravi', phone: '919876543210', fields: { city: 'Delhi' } }]);
});

test('JSON and TXT, safe CSV quoting, distinct template names and no name column', async () => {
  const input = file(JSON.stringify({ contacts: [{ Work: 'A@EXAMPLE.ORG', City: 'A,"B"', 'City!': '=1+1' }] }), 'json');
  const result = await contactImport(input, 'email', { mode: 'all', mapping: { destination: 0, extras: [1, 2] } }, 5);
  assert.deepEqual(result.headers, ['name', 'email', 'city', 'city_2']);
  const parsed = await parseEmailContacts(Buffer.from(result.csv), 'converted.csv');
  assert.deepEqual(parsed.contacts[0], { name: '', email: 'a@example.org', fields: { city: 'A,"B"', city_2: "'=1+1" } });
  const txt = await contactImport(file('Name\tEmail\tCity\nLee\ta@example.org\tTokyo', 'txt'), 'email', {}, 5);
  assert.equal(txt.destination, 1);
});

test('ambiguous destinations require a deliberate choice and short international numbers can be reimported', async () => {
  const input = file('Phone,Mobile\n+354 555 1234,9876543210');
  const opts = { mode: 'all', mapping: { destination: 0 } };
  assert.equal((await contactImport(input, 'whatsapp', {}, 10)).destination, -1);
  const result = await contactImport(input, 'whatsapp', opts, 10);
  const parsed = await parseContacts(Buffer.from(result.csv), 'converted.csv');
  assert.equal(parsed.contacts[0].phone, '3545551234');
  const again = await contactImport(file(result.csv), 'whatsapp', { mode: 'all', mapping: { destination: 1 } }, 10);
  assert.equal(again.total, 1);
});

test('invalid ranges, overlapping mappings and unsupported files cannot produce a sendable CSV', async () => {
  const input = file('Name,Mail,City\nJohn,j@example.org,Goa');
  for (const options of [{ mode: 'range', start: 1, end: 2 }, { mode: 'range', start: 2, end: 3 },
    { mode: 'first', count: 0 }, { mode: 'all', mapping: { destination: 1, extras: [1] } }]) {
    await assert.rejects(contactImport(input, 'email', { mapping, ...options }, 5), e => e.status === 400);
  }
  await assert.rejects(contactImport(file('test', 'pdf'), 'email', {}, 5), /Save the file/);
});
