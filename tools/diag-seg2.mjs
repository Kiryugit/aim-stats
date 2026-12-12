import { createRequire } from 'module';
const require = createRequire('F:/Manus/aim/evxl-dashboard-rust/package.json');
const { chromium } = require('playwright-core');
const browser = await chromium.connectOverCDP('http://127.0.0.1:9229');
const page = browser.contexts()[0].pages()[0];
const s = await page.evaluate(() => {
  const b = document.querySelector('#dbg-close-seg .is-on') || document.querySelector('#dbg-close-seg button');
  const c = getComputedStyle(b);
  return { txt: b.textContent, bg: c.backgroundColor, color: c.color, br: c.borderRadius, sh: c.boxShadow };
});
console.log(JSON.stringify(s));
await browser.close().catch(()=>{});
