import { createRequire } from 'module';
const require = createRequire('F:/Manus/aim/evxl-dashboard-rust/package.json');
const { chromium } = require('playwright-core');
const b = await chromium.connectOverCDP('http://127.0.0.1:9229');
const p = b.contexts()[0].pages()[0];
const s = await p.evaluate(() => {
  const info = (e) => { const c = getComputedStyle(e); const r = e.getBoundingClientRect(); return { bg: c.backgroundColor, bi: c.backgroundImage, h: r.height, w: r.width, top: r.top, left: r.left, filter: c.filter, op: c.opacity }; };
  const v = document.querySelector('.bg-vignette');
  const o = document.querySelector('.orb.o1');
  const screen = document.querySelector('#scr-overview');
  return { vignette: info(v), orb: info(o), screenBefore: (() => { const c = getComputedStyle(screen, '::before'); return { bi: c.backgroundImage.slice(0,140), bg: c.backgroundColor, op: c.opacity }; })(), mainBefore: (() => { const c = getComputedStyle(document.getElementById('main'), '::before'); return { bi: c.backgroundImage.slice(0,140), bg: c.backgroundColor, op: c.opacity }; })() };
});
console.log(JSON.stringify(s, null, 1));
await b.close().catch(()=>{});
