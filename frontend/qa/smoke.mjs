import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
import path from 'node:path';

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, headless: true });
try {
  for (const width of [390, 1366]) {
    const page = await browser.newPage({ viewport: { width, height: 844 } });
    page.setDefaultTimeout(8000);
    const errors = [];
    page.on('pageerror', err => errors.push(err.message));
    await page.addInitScript(() => localStorage.setItem('token', 'local-mock'));
    const submissions = [];
    // Intercept all traffic. Only built files and mock responses are served.
    await page.route('**/*', async route => {
      const req = route.request();
      const { pathname } = new URL(req.url());
      if (pathname.startsWith('/assets/')) return route.fulfill({ path: path.join('dist/assets', path.basename(pathname)) });
      if (req.isNavigationRequest()) return route.fulfill({ path: 'dist/app.html' });
      if (pathname === '/api/lists/import') {
        const body = req.postData();
        const headers = ['name', body.includes('alex@invalid.test') ? 'email' : 'phone'];
        const cells = ['Alex', headers[1] === 'email' ? 'alex@invalid.test' : '919000000001'];
        if (!body.includes('"mapping"')) return route.fulfill({ json: {
          sheets: [], columns: headers.map(title => ({ title })), name: 0, destination: 1, limit: 100, last: 2,
        } });
        return route.fulfill({ json: { headers, preview: [{ row: 2, cells }], skipped: [], total: 1,
          invalid: 0, duplicates: 0, csv: headers.join(',') + '\n' + cells.join(',') } });
      }
      if (pathname.endsWith('/preview')) return route.fulfill({ json: { text: 'Hello Alex Morgan' } });
      if (pathname.endsWith('/campaigns') && req.method() === 'POST') {
        submissions.push(req.postData().match(/name="submissionId"\s+([\w-]+)/)?.[1]);
        if (submissions.length === 1) return route.abort();
        return route.fulfill({ json: { campaign: { _id: 'mock' }, replayed: true,
          summary: { queued: 1, invalid: [], blankValues: [] } } });
      }
      return route.fulfill({ json: { user: { emailVerified: true }, campaigns: [], lists: [], templates: [], items: [], limits: {}, count: 0 } });
    });
    await page.goto('https://staging.invalid/email/new');
    await page.waitForURL('**/email');
    await page.getByText(/Bulk email is paused/).first().waitFor();
    assert.equal(await page.locator('a[href="/email/new"]').count(), 0);
    assert.equal(submissions.length, 0);
    {
      const kind = 'whatsapp';
      submissions.length = 0;
      await page.goto('https://staging.invalid/' + kind + '/new');
      const fillCampaign = async () => {
        await page.locator('input[maxlength="100"]').fill('Preview QA');
        await page.locator('textarea').fill('Hello {{name}}');
        await page.locator('input[type=file]').first().setInputFiles({ name: 'sample.csv', mimeType: 'text/csv',
          buffer: Buffer.from('name,phone\nAlex,919000000001') });
        await page.getByRole('button', { name: 'Preview contacts' }).click();
        await page.getByText(/1 unique recipient/).waitFor();
        await page.locator('input[type=checkbox]').last().check();
      };
      await fillCampaign();
      await page.getByText('Preview with sample contact').click();
      await page.getByText('Hello Alex Morgan', { exact: true }).waitFor();
      assert.equal(submissions.length, 0);
      const start = page.getByRole('button', { name: 'Start campaign', exact: true });
      await start.click();
      await page.getByText(/cannot reach the server/i).waitFor();
      if (width === 390) {
        await page.reload();
        await fillCampaign();
      }
      await start.click();
      await page.getByText(/No duplicate was created/).waitFor();
      assert.ok(submissions[0]);
      assert.deepEqual(submissions, [submissions[0], submissions[0]]);
      assert.equal(await page.evaluate(() => Object.keys(sessionStorage).filter(k => k.startsWith('campaign.pending.')).length), 0);
      assert.deepEqual(errors, []);
      console.log(kind, width, 'preview and lost-response retry passed');
    }
    await page.close();
  }
} finally {
  await browser.close();
}
