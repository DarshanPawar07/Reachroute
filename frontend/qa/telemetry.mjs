import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH });
const origin = 'https://www.reachroute.online';
try {
  const page = await browser.newPage();
  page.setDefaultTimeout(5000);
  const scripts = [];
  await page.route('**/*', route => {
    const req = route.request();
    const path = new URL(req.url()).pathname;
    if (path.startsWith('/_vercel/')) {
      scripts.push(path);
      return route.fulfill({contentType:'application/javascript', body:''});
    }
    if (req.isNavigationRequest()) {
      const file = 'dist' + path + '/index.html';
      return route.fulfill({path:existsSync(file) ? file : 'dist/app.html'});
    }
    if (path.startsWith('/assets/')) return route.fulfill({path:'dist'+path});
    return route.fulfill({json:{}});
  });
  await page.goto(origin + '/');
  await page.waitForFunction(() => window.vaq?.length === 2 && window.siq?.length);
  await page.locator('header a[href="/pricing"]:visible').first().click();
  await page.waitForFunction(() => window.vaq.length === 3);
  assert.deepEqual(scripts.sort(), ['/_vercel/insights/script.js','/_vercel/speed-insights/script.js']);
  assert.deepEqual(await page.evaluate(() => window.vaq.slice(1)), ['/', '/pricing'].map(path => ['pageview',{route:path,path}]));
  const check = () => page.evaluate(() => {
    const a = window.vaq[0][1], s = window.siq[0][1];
    const url = location.href;
    return [a({type:'pageview',url}), s({type:'vital',url,route:'/secret/123'}),
      a({type:'event',url}), a({type:'pageview',url:url+'?token=secret'}),
      s({type:'vital',url:location.origin+'/whatsapp/campaigns/123'})];
  });
  assert.deepEqual(await check(), [{type:'pageview',url:origin+'/pricing'},
    {type:'vital',url:origin+'/pricing',route:'/pricing'},null,null,null]);
  await page.locator('header a[href="/login"]:visible').first().click();
  await page.waitForURL('**/login');
  assert.deepEqual(await check(), Array(5).fill(null));
  scripts.length = 0;
  for (const path of ['/login','/register','/auth/callback?code=secret','/billing','/dashboard',
    '/whatsapp/campaigns/123','/admin','/tools/csv-phone-cleaner','/tools/fee-reminder-generator',
    '/contact','/?email=example','/#token','/unknown']) {
    await page.goto(origin+path,{waitUntil:'networkidle'});
    assert.deepEqual(scripts,[],path);
  }
  await page.goto(origin+'/',{referer:origin+'/reset-password?token=secret',waitUntil:'networkidle'});
  await page.evaluate(()=>localStorage.setItem('token','fake'));
  await page.goto(origin+'/pricing',{waitUntil:'networkidle'});
  assert.deepEqual(scripts,[]);
  console.log('Public telemetry, SPA navigation and sensitive route exclusions passed');
} finally { await browser.close(); }
