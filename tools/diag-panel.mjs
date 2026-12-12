import { createRequire } from 'module';
const require = createRequire('F:/Manus/aim/evxl-dashboard-rust/package.json');
const { chromium } = require('playwright-core');
const b = await chromium.connectOverCDP('http://127.0.0.1:9229');
const p = b.contexts()[0].pages()[0];
await p.evaluate(() => document.getElementById('tab-overview')?.click());
await p.waitForTimeout(600);
const s = await p.evaluate(() => {
  const q = (sel) => { const e = document.querySelector(sel); if (!e) return null; const c = getComputedStyle(e); const r=e.getBoundingClientRect(); return { bg:c.backgroundColor, bi:c.backgroundImage.slice(0,80), border:c.borderTopWidth+' '+c.borderTopColor, radius:c.borderRadius, pad:c.padding, shadow:c.boxShadow.slice(0,60), w:Math.round(r.width), h:Math.round(r.height) }; };
  return { panel:q('#scr-overview .panel:not(.identity)'), identity:q('.identity'), hero:q('.hero-card:not(.is-lead)'), lead:q('.hero-card.is-lead'), title:q('#scr-overview .panel-title'), sectionTitle:q('#scr-overview .section-title h2') };
});
console.log(JSON.stringify(s, null, 1));
await b.close().catch(()=>{});
