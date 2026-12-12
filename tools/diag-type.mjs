import { createRequire } from 'module';
const require = createRequire('F:/Manus/aim/evxl-dashboard-rust/package.json');
const { chromium } = require('playwright-core');
const b = await chromium.connectOverCDP('http://127.0.0.1:9229');
const p = b.contexts()[0].pages()[0];
const s = await p.evaluate(() => {
  const g=(sel)=>{const e=document.querySelector(sel);if(!e)return null;const c=getComputedStyle(e);return {fs:c.fontSize,fw:c.fontWeight,ls:c.letterSpacing,tt:c.textTransform,color:c.color,ff:c.fontFamily.split(',')[0],ta:c.textAlign};};
  return { h2:g('#scr-overview .section-title h2'), en:g('#scr-overview .section-title .en'), pt:g('.panel-title'), heroEn:g('.hero-label .en'), heroCn:g('.hero-label .cn'), heroNum:g('.hero-value .num'), statK:g('.stat .k'), statV:g('.stat .v'), name:g('.identity .name'), tabCn:g('.tab .cn'), sideCap:g('.side-cap') };
});
console.log(JSON.stringify(s, null, 1));
await b.close().catch(()=>{});
