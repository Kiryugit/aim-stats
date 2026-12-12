import { createRequire } from 'module';
const require = createRequire('F:/Manus/aim/evxl-dashboard-rust/package.json');
const { chromium } = require('playwright-core');
const browser = await chromium.connectOverCDP('http://127.0.0.1:9229');
const page = browser.contexts()[0].pages()[0];
const s = await page.evaluate(() => {
  const seg = document.getElementById('dbg-close-seg');
  const kids = [...seg.children].map(k => { const c = getComputedStyle(k); return { tag: k.tagName, cls: k.className, bg: c.backgroundColor, pos: c.position } });
  const before = getComputedStyle(seg, '::before');
  return { kids, before: { content: before.content, bg: before.backgroundColor, w: before.width, pos: before.position } };
});
console.log(JSON.stringify(s));
await browser.close().catch(()=>{});
