import { createRequire } from 'module';
const require = createRequire('F:/Manus/aim/evxl-dashboard-rust/package.json');
const { chromium } = require('playwright-core');
const browser = await chromium.connectOverCDP('http://127.0.0.1:9229');
const page = browser.contexts()[0].pages()[0];
await page.waitForTimeout(1500);
await page.evaluate(() => { const b = document.getElementById('btn-settings'); if (b) { b.scrollIntoView(); b.click(); } });
await page.waitForTimeout(900);
await page.evaluate(() => { const b = document.querySelector('#set-nav [data-goto="bg"]'); if (b) b.click(); });
await page.waitForTimeout(500);
const r = await page.evaluate(() => {
  const g = (el) => el ? { r: getComputedStyle(el).borderRadius, bg: getComputedStyle(el).backgroundColor } : null;
  return { navOn: g(document.querySelector('#set-nav .set-nav-i.is-on')), segOn: g(document.querySelector('#dbg-close-seg button.is-on')) };
});
console.log(JSON.stringify(r));
await page.screenshot({ path: 'shots/app-settings-bg2.png' });
await browser.close().catch(()=>{});
