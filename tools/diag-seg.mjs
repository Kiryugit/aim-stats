import { createRequire } from 'module';
const require = createRequire('F:/Manus/aim/evxl-dashboard-rust/package.json');
const { chromium } = require('playwright-core');
const browser = await chromium.connectOverCDP('http://127.0.0.1:9229');
const page = browser.contexts()[0].pages()[0];
const r = await page.evaluate(() => {
  const q = (s) => document.querySelector(s);
  const g = (el) => el ? { r: getComputedStyle(el).borderRadius, bg: getComputedStyle(el).backgroundColor, h: Math.round(el.getBoundingClientRect().height) } : null;
  const segOn = q('#dbg-close-seg button.is-on');
  const navOn = q('#set-nav .set-nav-i.is-on');
  const seg = q('#dbg-close-seg') ;
  return { segOn: g(segOn), navOn: g(navOn), seg: g(seg), sw: g(q('#sfx-on')) };
});
console.log(JSON.stringify(r));
await browser.close().catch(()=>{});
