import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const read = file => readFile(file, 'utf8');
const backend = await read('../backend/src/legal/documents.js');
assert.ok((await read('src/site/policies.js')).includes(backend.slice(backend.indexOf('export const VERSIONS'), backend.indexOf('const BUILDERS')).trim()));
const urls = [...(await read('dist/sitemap.xml')).matchAll(/<loc>(.*?)<\/loc>/g)].map(m => new URL(m[1]));
const cfg = JSON.parse(await read('vercel.json'));
const origin = 'https://www.reachroute.online';
for (const host of ['reachroute.online','reachroute.vercel.app']) {
  assert.ok(cfg.redirects.some(r => r.has[0].value === host && r.permanent && r.destination === origin + '/:path*'));
}
assert.doesNotMatch(await read('dist/robots.txt'), /Disallow/i);
for (const shell of ['404','app']) assert.match(await read('dist/' + shell + '.html'), /noindex/);
const titles = new Set(), descriptions = new Set();
for (const url of urls) {
  const html = await read('dist' + url.pathname + '/index.html');
  assert.equal(url.origin, origin);
  assert.ok(html.includes('rel="canonical" href="' + url.href + '"'));
  assert.equal(html.match(/<h1\b/g)?.length, 1, url.pathname);
  assert.doesNotMatch(html,/noindex|Razorpay|₹799|ban-proof/i);
  titles.add(html.match(/<title>(.+?)<\/title>/)[1]);
  descriptions.add(html.match(/name="description" content="([^"]+)"/)[1]);
  const graphs = [...html.matchAll(/<script type="application\/ld\+json"[^>]*>(.*?)<\/script>/gs)].map(m=>JSON.parse(m[1]));
  assert.match(JSON.stringify(graphs),url.pathname === '/' ? /SoftwareApplication/ : /BreadcrumbList/);
  for (const [,href] of html.matchAll(/<a\b[^>]*href="(\/[^"]*)"/g)) {
    const target = new URL(href,origin).pathname;
    if (target.startsWith('/features/')) { await read('dist'+target+'/index.html'); continue; }
    assert.ok(urls.some(u=>u.pathname===target) || cfg.rewrites.some(r=>r.source===target), target);
  }
}
assert.equal(titles.size,urls.length);
assert.equal(descriptions.size,urls.length);
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH });
try {
  for (const width of [360,1280]) {
    const page = await browser.newPage({viewport:{width,height:800}});
    page.setDefaultTimeout(8000);
    const writes = [];
    await page.route('**/*',route=>{
      const req=route.request(), path=new URL(req.url()).pathname;
      if(req.method()!=='GET') writes.push(path);
      if(req.isNavigationRequest()) return route.fulfill({path:'dist'+path+'/index.html'});
      if(path.startsWith('/assets/')) return route.fulfill({path:'dist'+path});
      return route.fulfill({json:{}});
    });
    await page.goto(origin+'/tools/fee-reminder-generator');
    await page.getByLabel('Parent name').fill('Neha');
    await page.getByLabel('Amount due').fill('0');
    assert.ok(await page.getByText('Copy message').isDisabled());
    await page.getByLabel('Amount due').fill('2300');
    assert.match(await page.locator('textarea').inputValue(),/Neha.*2,300.*STOP/);
    await page.goto(origin+'/tools/csv-phone-cleaner');
    await page.locator('input[type=file]').setInputFiles({name:'list.csv',mimeType:'text/csv',
      buffer:Buffer.from('name,phone,note\n"A,B",9876543210,=1+1\nC,+91 9876543210,test\nD,123,no')});
    await page.getByText('1 unique · 1 invalid · 1 duplicates').waitFor();
    const download = page.waitForEvent('download');
    await page.getByText('Download cleaned CSV').click();
    const csv=await read(await (await download).path());
    assert.match(csv,/"A,B",919876543210,"?'=1\+1/);
    assert.equal(csv.split('\n').length,2);
    assert.deepEqual(writes,[]);
    await page.close();
  }
  console.log('SEO and tool tests passed');
} finally { await browser.close(); }
