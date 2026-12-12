import { createRequire } from 'module';
const require = createRequire('F:/Manus/aim/evxl-dashboard-rust/package.json');
const { chromium } = require('playwright-core');
const b = await chromium.connectOverCDP('http://127.0.0.1:9229');
const p = b.contexts()[0].pages()[0];
const s = await p.evaluate(() => {
  const g = (sel) => { const e = document.querySelector(sel); if (!e) return null; const c = getComputedStyle(e); const r = e.getBoundingClientRect(); return { disp: c.display, op: c.opacity, bg: c.backgroundColor, bi: c.backgroundImage.slice(0,100), h: r.height, w: r.width, top: r.top, cls: e.className }; };
  return {
    html: (() => { const c = getComputedStyle(document.documentElement); return { bg: c.backgroundColor, bi: c.backgroundImage.slice(0,100) }; })(),
    loading: g('#loadingbar'), lbInner: g('#loadingbar > i'),
    topbar: g('.topbar'), main: g('#main'), sidebar: g('#sidebar'),
    fixed: [...document.querySelectorAll('body *')].filter(e => { const c = getComputedStyle(e); const r = e.getBoundingClientRect(); return c.position === 'fixed' && r.height > 0 && r.height < 12 && r.width > 500; }).map(e => ({ cls: e.className, id: e.id, tag: e.tagName, h: e.getBoundingClientRect().height, bg: getComputedStyle(e).backgroundImage.slice(0,80) }))
  };
});
console.log(JSON.stringify(s, null, 1));
await b.close().catch(()=>{});
