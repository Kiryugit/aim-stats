import { createRequire } from 'module';
const require = createRequire('F:/Manus/aim/evxl-dashboard-rust/package.json');
const { chromium } = require('playwright-core');
const b = await chromium.connectOverCDP('http://127.0.0.1:9229');
const p = b.contexts()[0].pages()[0];
const s = await p.evaluate(() => {
  const g = (el) => el ? { bg: getComputedStyle(el).backgroundImage, bc: getComputedStyle(el).backgroundColor, op: getComputedStyle(el).opacity, disp: getComputedStyle(el).display } : null;
  const out = {};
  out.body = { bg: getComputedStyle(document.body).backgroundColor, before: g(document.body, '::before') };
  out.sidebar = { w: document.getElementById('sidebar').getBoundingClientRect().width, bg: getComputedStyle(document.getElementById('sidebar')).backgroundImage };
  out.tabActive = (() => { const t = document.querySelector('#tabs .tab.is-active'); const r = t.getBoundingClientRect(); const c = getComputedStyle(t); return { w: r.width, h: r.height, bg: c.backgroundColor, img: c.backgroundImage.slice(0,120) }; })();
  out.bgLayers = [...document.querySelectorAll('.bg > *')].map(e => ({ cls: e.className, disp: getComputedStyle(e).display, op: getComputedStyle(e).opacity, bg: getComputedStyle(e).backgroundImage.slice(0,90) }));
  out.main = { w: document.getElementById('main').getBoundingClientRect().width, pad: getComputedStyle(document.getElementById('main')).padding };
  return out;
});
console.log(JSON.stringify(s, null, 1));
await b.close().catch(()=>{});
