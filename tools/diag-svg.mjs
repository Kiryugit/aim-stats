import { createRequire } from 'module';
const require = createRequire('F:/Manus/aim/evxl-dashboard-rust/package.json');
const { chromium } = require('playwright-core');
const b = await chromium.connectOverCDP('http://127.0.0.1:9229');
const p = b.contexts()[0].pages()[0];
await p.evaluate(() => document.getElementById('tab-overview')?.click());
await p.waitForTimeout(700);
const s = await p.evaluate(() => {
  const svg = document.querySelector('.radar-wrap svg');
  const line = document.querySelector('#scr-history svg path, #scr-history svg polyline');
  return { radar: svg ? svg.outerHTML.slice(0, 1200) : null };
});
console.log(JSON.stringify(s, null, 1).slice(0, 2500));
await b.close().catch(()=>{});
