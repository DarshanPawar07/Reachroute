// Use the real conversion code with a generated workbook. Do not contact providers.
import { chromium } from 'playwright-core';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';

const backend = path.resolve(process.env.QA_BACKEND_DIR || '../backend');
const ExcelJS = createRequire(path.join(backend, 'package.json'))('exceljs');
const { contactImport } = await import(pathToFileURL(path.join(backend, 'src/utils/contactImport.js')));
const wb = new ExcelJS.Workbook();
wb.addWorksheet('Instructions').addRow(['Notes']);
const sheet = wb.addWorksheet('Customers');
sheet.addRow(['Name', 'Work inbox', 'Mobile', 'Region', 'Internal notes']);
for (let n = 2; n <= 110; n++) sheet.addRow(['Name ' + n, 'u' + n + '@example.org', 919876540000 + n, 'Pune', 'omitted']);
const buffer = Buffer.from(await wb.xlsx.writeBuffer());

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH });
try {
  for (const width of [390, 1366]) {
    const page = await browser.newPage({ viewport: { width, height: 844 }, isMobile: width === 390, hasTouch: width === 390 });
    page.setDefaultTimeout(15000);
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.addInitScript(() => localStorage.setItem('token', 'local-mock'));
    await page.route('**/*', async route => {
      const req = route.request();
      const { pathname } = new URL(req.url());
      if (pathname.startsWith('/assets/')) return route.fulfill({ path: path.join('dist/assets', path.basename(pathname)) });
      if (req.isNavigationRequest()) return route.fulfill({ path: 'dist/app.html' });
      if (pathname === '/api/lists/import') {
        const form = await new Request(req.url(), { method: 'POST', headers: { 'content-type': req.headers()['content-type'] },
          body: req.postDataBuffer() }).formData();
        const f = form.get('file');
        const json = await contactImport({ originalname: f.name, buffer: Buffer.from(await f.arrayBuffer()) },
          form.get('kind'), JSON.parse(form.get('options')), 100);
        return route.fulfill({ json });
      }
      return route.fulfill({ json: { user: { emailVerified: true }, lists: [], templates: [], items: [], limits: {}, count: 0 } });
    });
    for (const kind of ['whatsapp', 'lists']) {
      await page.goto('https://staging.invalid/' + (kind === 'lists' ? 'lists' : kind + '/new'));
      await page.locator('input[type=file]').first().setInputFiles({ name: 'customers.xlsx',
        mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer });
      await page.getByLabel('Worksheet').selectOption('1');
      await page.locator('summary').filter({ hasText: 'Extra columns' }).click();
      await page.getByText('Clear extras').click();
      await page.getByRole('checkbox', { name: /4. Region/ }).check();
      await page.getByLabel('Which contacts?').selectOption('range');
      await page.getByLabel('From row').fill('45');
      await page.getByLabel('Through row').fill('105');
      const button = name => page.getByRole('button', { name, exact: true });
      await button('Preview contacts').click();
      await page.getByText(/61 unique recipients/).waitFor();
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
      const [d] = await Promise.all([page.waitForEvent('download'), button('Download CSV').click()]);
      const csv = await readFile(await d.path(), 'utf8');
      assert.ok(csv.includes('Name 45,') && csv.includes('Name 105,') && csv.includes('Pune'));
      assert.ok(!csv.includes('omitted') && !csv.includes('Name 106,'));
      assert.ok(csv.includes('name,phone,region'));
      await button('First 50').click();
      assert.equal(await button('Download CSV').count(), 0);
      await button('Preview contacts').click();
      await page.getByText(/50 unique recipients/).waitFor();
      if (kind === 'lists') {
        await page.getByRole('combobox', { name: /^Type/ }).selectOption('email');
        assert.equal(await button('Download CSV').count(), 0);
      }
      assert.deepEqual(errors, []);
      console.log(kind, width, 'Excel conversion, CSV download, range and first 50 passed');
    }
    await page.close();
  }
} finally {
  await browser.close();
}
