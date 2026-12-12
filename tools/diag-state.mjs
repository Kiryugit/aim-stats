import { createRequire } from 'module';
const require = createRequire('F:/Manus/aim/evxl-dashboard-rust/package.json');
const { chromium } = require('playwright-core');
const browser = await chromium.connectOverCDP('http://127.0.0.1:9229');
const pages = browser.contexts()[0].pages();
console.log('pages=' + pages.length);
for (const p of pages) console.log('url=' + p.url());
const page = pages[0];
const s = await page.evaluate(() => ({
  hash: location.hash,
  cls: document.body.className,
  scr: [...document.querySelectorAll('.scr')].map(e => e.id + ':' + getComputedStyle(e).display).join(','),
  nav: [...document.querySelectorAll('#set-nav .set-nav-i')].length,
  err: window.__evxlErr || null
}));
console.log(JSON.stringify(s));
await browser.close().catch(()=>{});
