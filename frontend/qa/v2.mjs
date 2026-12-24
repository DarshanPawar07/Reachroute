import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
import path from 'node:path';

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH });
try {
  for (const width of [320, 390, 768, 1366]) {
    const page = await browser.newPage({ viewport: { width, height: 844 }, hasTouch: width < 1024 });
    page.setDefaultTimeout(12000);
    const errors = [];
    const requests = [];
    page.on('pageerror', e => errors.push(e.message));
    const email = 'customer@example.com';
    let required = true;
    let offline = true;
    const root = 'https://staging.invalid';
    const fits = async () => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), width + ' ' + page.url());
    await page.route('**/*', async route => {
      const req = route.request();
      const url = new URL(req.url()).pathname;
      if (url.startsWith('/assets/')) return route.fulfill({ path: path.join('dist/assets', path.basename(url)) });
      if (req.isNavigationRequest()) return route.fulfill({ path: 'dist/app.html' });
      requests.push([req.method(), url]);
      if (url.endsWith('/forgot-password') && offline) return route.fulfill({ status: 503, json: {
        error: 'Password recovery is temporarily unavailable. Please contact support.', code: 'recovery_unavailable',
      } });
      if (url === '/api/billing/upi/request') {
        assert.deepEqual(req.postDataJSON(), { planKey: 'premium', interval: 'year' });
        return route.fulfill({ json: {} });
      }
      if (url === '/api/billing/upi') return route.fulfill({ json: { requests: [] } });
      if (url === '/api/billing') return route.fulfill({ json: {
        enabled: false, upi: { id: 'demo@test', name: 'Test' }, current: { key: 'free', name: 'Free' }, profile: {},
        usage: { lifetime: { whatsapp: { used: 0, cap: 50 } }, month: { cap: 0 } },
        plans: [['pro','Pro',399],['premium','Premium',899]].map(([key,name,priceMonthly]) => ({
          key, name, priceMonthly, priceYearly: priceMonthly * 10, limits: {
            monthlyCap: key === 'pro' ? 3000 : 10000, waDailyCap: key === 'pro' ? 200 : 500, waHourlyCap: 40, maxActiveCampaigns: 3, waMaxUpload: 200,
            maxLists: 20, maxListContacts: 5000, maxTemplates: 50, waAttachmentMb: 16,
          },
        })),
      } });
      return route.fulfill({ json: {
        token: 'local-mock', user: { email, emailVerified: false }, verificationRequired: required,
        settings: { host: 'mail.example.com' }, recent: [], campaigns: [], items: [], count: 0, invoices: [],
        whatsapp: { status: 'disconnected', sent: 0, failed: 0, daily: [] },
        email: { sent: 0, failed: 0, daily: [] }, optOuts: { whatsappStopped: 0, emailUnsubscribed: 0, emailBounced: 0, emailComplaints: 0 },
      } });
    });
    const submit = async () => page.locator('button[type=submit]').click();
    await page.goto(root + '/forgot-password');
    await page.fill('#email', email);
    await submit();
    await page.getByText(/temporarily unavailable/).waitFor();
    offline = false;
    await submit();
    await page.getByText(/If an account exists/).waitFor();
    await fits();
    for (required of [true, false]) {
      await page.goto(root + '/register');
      await page.fill('#email', email);
      await page.fill('#password', 'Local-demo-123!');
      await page.check('input[type=checkbox]');
      await submit();
      if (required) {
        await page.waitForSelector('#otp');
        assert.equal(await page.evaluate(() => localStorage.token), undefined);
      } else {
        await page.waitForURL('**/dashboard');
        await page.getByText('View email history').waitFor();
        assert.equal(await page.locator('#otp').count(), 0);
      }
      await fits();
    }
    await page.goto(root + '/email/settings');
    await page.getByText('Remove Outgoing mail').click();
    await page.getByRole('button', { name: 'Remove', exact: true }).click();
    await page.getByText('No saved connection.').waitFor();
    assert.ok(requests.some(([method,url]) => method === 'DELETE' && url === '/api/email/settings'));
    assert.ok(!requests.some(([method,url]) => ['POST','PUT'].includes(method) && url.startsWith('/api/email/')));
    assert.equal(await page.locator('input[type=password]').count(), 0);
    await fits();
    await page.goto(root + '/billing');
    await page.getByText('Yearly', { exact: true }).click();
    const text = await page.locator('body').innerText();
    for (const rate of ['₹3,990','₹8,990']) assert.ok(text.includes(rate));
    assert.doesNotMatch(text, /razorpay|checkout/i);
    await Promise.all([
      page.waitForResponse(r => r.url().endsWith('/api/billing/upi/request')),
      page.getByText('Pay for Premium by UPI').click(),
    ]);
    await fits();
    assert.deepEqual(errors, []);
    await page.close();
    console.log(width, 'account recovery, verification, saved credentials and yearly billing passed');
  }
} finally {
  await browser.close();
}
