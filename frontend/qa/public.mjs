import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

const sitemap = await readFile('dist/sitemap.xml', 'utf8');
const urls = [...sitemap.matchAll(/<loc>(.*?)<\/loc>/g)].map(m => new URL(m[1]).pathname);
assert.ok(urls.length >= 14);
const hidden = ['bulk-facebook-messaging','bulk-instagram-messaging','bulk-email-sending'].map(slug => '/features/' + slug);
assert.ok(hidden.every(path => !urls.includes(path)));
urls.push(...hidden);
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH });
try {
  for (const width of [320, 844, 1366]) {
    const mobile = width < 1024;
    const page = await browser.newPage({
      viewport: { width, height: width === 844 ? 390 : 740 }, hasTouch: mobile, isMobile: mobile,
    });
    page.setDefaultTimeout(6000);
    const errors = [];
    page.on('pageerror', err => errors.push(page.url() + ' ' + err.message));
    await page.route('**/*', async route => {
      const req = route.request();
      const { pathname } = new URL(req.url());
      // Exercise the actual HTML sent on first load, including the React boundary.
      if (req.isNavigationRequest()) return route.fulfill({ path: path.join('dist', pathname, 'index.html') });
      if (pathname.startsWith('/assets/')) return route.fulfill({ path: path.join('dist/assets', path.basename(pathname)) });
      return route.fulfill({ json: { plans: [] } });
    });
    for (const url of urls) {
      await page.goto('https://staging.invalid' + url);
      if (url === '/pricing') {
        const copy = await page.locator('body').innerText();
        for (const price of ['₹399', '₹899', '₹3,990', '₹8,990']) assert.ok(copy.includes(price), price);
        assert.doesNotMatch(copy, /100 emails|₹699|₹1,499/i);
      }
      if (hidden.includes(url)) assert.match(await page.locator('meta[name=robots]').getAttribute('content'), /noindex/);
      if (mobile) {
        await page.getByLabel('Open menu').tap();
        await page.locator('#mobile-menu a[href="/login"]').tap({ trial: true });
        await page.getByLabel('Close menu').tap();
        const targets = await page.locator('footer li a, nav[aria-label="Breadcrumb"] a').evaluateAll(links => links.map(a => a.getBoundingClientRect().toJSON()));
        assert.ok(targets.length && targets.every(r => r.width >= 44 && r.height >= 44), url + ' navigation targets');
      } else {
        await page.locator('header a[href="/login"]').click({ trial: true });
      }
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), url);
      assert.deepEqual(errors, []);
    }
    await page.close();
    console.log(width, urls.length, 'public pages passed');
  }
} finally {
  await browser.close();
}
