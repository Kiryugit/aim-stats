import { createRequire } from 'module';
const require = createRequire('F:/Manus/aim/evxl-dashboard-rust/package.json');
const { chromium } = require('playwright-core');
const b = await chromium.connectOverCDP('http://127.0.0.1:9229');
const p = b.contexts()[0].pages()[0];
await p.evaluate(() => document.getElementById('tab-overview')?.click());
await p.waitForTimeout(800);
const s = await p.evaluate(() => {
  const el = (x) => document.querySelector(x);
  const cs = (x, pseudo) => el(x) ? getComputedStyle(el(x), pseudo) : null;
  const r = (x) => { const e = el(x); return e ? e.getBoundingClientRect() : null; };
  const tab = r('#tabs .tab.is-active');
  const C = cs('#tabs .tab.is-active');
  return {
    url: location.hash,
    sidebarW: r('#sidebar')?.width,
    mainPad: cs('#main')?.padding,
    tabBox: tab ? { w: tab.width, h: tab.height, x: tab.x, y: tab.y } : null,
    tabBg: C?.backgroundColor, tabImg: C?.backgroundImage.slice(0, 80),
    bodyBg: getComputedStyle(document.body).backgroundColor,
    bodyBefore: (() => { const c = getComputedStyle(document.body, '::before'); return { bg: c.backgroundImage, op: c.opacity, display: c.display }; })(),
    bgLayers: [...document.querySelectorAll('.bg > *')].map(e => ({ cls: e.className, disp: getComputedStyle(e).display, op: getComputedStyle(e).opacity })),
    enVisible: [...document.querySelectorAll('.tab .en')].slice(0,2).map(e => getComputedStyle(e).display)
  };
});
console.log(JSON.stringify(s, null, 1));
await b.close().catch(()=>{});
