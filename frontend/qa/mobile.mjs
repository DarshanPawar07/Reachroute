import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
import path from 'node:path';

import { normalizeApiBase } from '../src/lib/apiBase.js';

for (const suffix of ['', '/', '///']) {
  assert.equal(normalizeApiBase('https://api.staging.invalid' + suffix) + '/api/auth/me',
    'https://api.staging.invalid/api/auth/me');
}

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, headless: true });
try {
  for (const mobile of [true, false]) {
    const page = await browser.newPage({
      viewport: { width: mobile ? 320 : 1366, height: 740 }, isMobile: mobile, hasTouch: mobile,
    });
    page.setDefaultTimeout(6000);
    const errors = [];
    page.on('pageerror', err => errors.push(err.message));
    await page.addInitScript(() => localStorage.setItem('token', 'local-mock'));
    let session = { status: 'disconnected' };
    const numbers = [];
    await page.route('**/*', async route => {
      const req = route.request();
      const { pathname } = new URL(req.url());
      if (pathname.startsWith('//api/')) errors.push('Double slash in API request');
      if (pathname.startsWith('/assets/')) return route.fulfill({ path: path.join('dist/assets', path.basename(pathname)) });
      if (req.isNavigationRequest()) return route.fulfill({ path: 'dist/app.html' });
      if (pathname === '/api/lists/sample') return route.fulfill({ json: {
        list: { kind: 'email', name: 'Sample', total: 0, fresh: 0 }, contacts: [], limit: 50,
      } });
      if (pathname.endsWith('/campaigns/sample')) return route.fulfill({ json: {
        campaign: { name: 'Sample', status: 'paused', total: 0, sentCount: 0, failedCount: 0, skippedCount: 0 }, recipients: [],
      } });
      if (pathname === '/api/whatsapp/pair-code') {
        numbers.push(req.postDataJSON().phone);
        if (numbers.length === 1) return route.fulfill({ status: 400, json: { error: 'Include country code' } });
        session = { status: 'qr' };
        return route.fulfill({ json: { code: 'ABCD1234' } });
      }
      if (pathname === '/api/whatsapp/connect') {
        session = { status: 'qr', qr: 'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg"/>' };
      }
      if (['/api/whatsapp/status', '/api/whatsapp/connect'].includes(pathname)) return route.fulfill({ json: session });
      return route.fulfill({ json: { user: { emailVerified: true }, campaigns: [], lists: [], templates: [], items: [], limits: {}, count: 0 } });
    });
    const fits = async () => {
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      assert.ok(overflow <= 1, page.url() + ' overflow by ' + overflow);
    };
    const checkTarget = async name => {
      const link = page.getByRole('link', { name, exact: true });
      await link.waitFor();
      const box = await link.boundingBox();
      assert.ok(box.width >= 44 && box.height >= 44, name + ' target too small');
    };
    const checkDialog = async () => {
      const trigger = button('Cancel linking');
      await trigger.focus();
      await trigger.press('Enter');
      const dialog = page.getByRole('alertdialog');
      await dialog.waitFor();
      for (const key of ['Shift+Tab', 'Tab', 'Tab', 'Tab']) {
        await page.keyboard.press(key);
        assert.ok(await dialog.evaluate(el => el.contains(document.activeElement)));
      }
      await page.keyboard.press('Escape');
      await dialog.waitFor({ state: 'hidden' });
      assert.ok(await trigger.evaluate(el => document.activeElement === el));
    };
    const button = name => page.getByRole('button', { name, exact: true });
    await page.goto('https://staging.invalid/whatsapp');
    if (mobile) {
      const phone = page.locator('input[type=tel]');
      await phone.fill('123');
      await button('Get linking code').tap();
      await page.getByText('Include country code').waitFor();
      await phone.fill('+91 98765 43210');
      await button('Get linking code').tap();
      await page.getByText('ABCD 1234').waitFor();
      assert.deepEqual(numbers, ['123', '+91 98765 43210']);
      await fits();
      await checkDialog();
      session = { status: 'connecting' };
      await button('Check connection').tap();
      await page.getByText(/Reconnecting/).waitFor();
      assert.equal(await page.locator('output').innerText(), 'ABCD 1234');
      session = { status: 'qr' };
      await button('Check connection').tap();
      await page.getByText(/Reconnecting/).waitFor({ state: 'hidden' });
      assert.equal(await page.locator('output').innerText(), 'ABCD 1234');
      session = { status: 'connected' };
      await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
      await page.getByText('New campaign', { exact: true }).first().waitFor();
      assert.equal(await page.locator('output').count(), 0);
      await button('Menu').tap();
      await fits();
      await page.locator('#app-menu a[href="/email"]').first().tap();
      await page.waitForURL('**/email');
      await button('Menu').waitFor();

      // The one-minute display limit must still apply during reconnection.
      session = { status: 'disconnected' };
      await page.clock.install();
      await page.goto('https://staging.invalid/whatsapp');
      await phone.fill('+91 98765 43210');
      await button('Get linking code').tap();
      await page.getByText('ABCD 1234').waitFor();
      await page.clock.fastForward(40000);
      session = { status: 'connecting' };
      await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
      await page.getByText(/Reconnecting/).waitFor();
      await page.clock.fastForward(21000);
      await page.getByText(/Code hidden after one minute/).waitFor();
      assert.equal(await page.locator('output').count(), 0);
      for (const url of ['/lists/sample', '/email/campaigns/sample', '/whatsapp/campaigns/sample']) {
        await page.goto('https://staging.invalid' + url);
        await checkTarget('Back');
        await fits();
      }
      for (const channel of ['email', 'whatsapp']) {
        await page.goto('https://staging.invalid/' + channel + '/new');
        await page.setViewportSize({ width: 320, height: 740 });
        if (channel === 'email') {
          await page.waitForURL('**/email');
          await page.getByText(/Bulk email is paused/).first().waitFor();
          assert.equal(await page.getByText('At a set time').count(), 0);
          await fits();
          continue;
        }
        await checkTarget('Cancel');
        await page.getByText('At a set time').tap();
        await page.getByText('Only send during certain hours').tap();
        await page.locator('input[type=datetime-local]').waitFor();
        for (const width of [320, 375, 430, 768, 844, 1024]) {
          await page.setViewportSize({ width, height: width === 844 ? 390 : 740 });
          await fits();
        }
      }
    } else {
      await button('Show QR code').click();
      await page.getByAltText('WhatsApp link QR code').waitFor();
      await checkDialog();
      await fits();
    }
    assert.deepEqual(errors, []);
    await page.close();
    console.log(mobile ? 'Mobile pairing, menu and scheduling passed' : 'Desktop QR passed');
  }
} finally {
  await browser.close();
}
