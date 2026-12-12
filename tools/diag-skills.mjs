import { createRequire } from 'module';
const require = createRequire('F:/Manus/aim/evxl-dashboard-rust/package.json');
const { chromium } = require('playwright-core');
const b = await chromium.launch({ channel: 'chrome', headless: true });
const ctx = await b.newContext({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: 1 });
const p = await ctx.newPage();
await p.goto('http://127.0.0.1:8098/?v='+Date.now(), { waitUntil:'load' });
await p.waitForSelector('#wl-owner',{timeout:15000}).catch(()=>{});
await p.click('#wl-owner').catch(()=>{});
await p.waitForSelector('.identity .name',{timeout:20000}).catch(()=>{});
await p.waitForTimeout(2500);
await p.evaluate(()=>document.getElementById('tab-skills')?.click());
await p.waitForTimeout(900);
const s = await p.evaluate(() => {
  const out = { bars: [], lefts: [] };
  for (const e of document.querySelectorAll('#scr-skills *')) {
    const c = getComputedStyle(e); const r = e.getBoundingClientRect();
    if (r.width<2||r.height<1) continue;
    const s = c.backgroundColor+' '+c.backgroundImage;
    if (/77, 227, 255|56, 189, 248/.test(s) && r.height>2 && r.height<8) out.bars.push({ cls:String(e.className), tag:e.tagName, bg:c.backgroundColor, img:c.backgroundImage.slice(0,60), w:Math.round(r.width), h:Math.round(r.height) });
    if (c.borderLeftWidth !== '0px' && /77, 227, 255|56, 189, 248/.test(c.borderLeftColor)) out.lefts.push({ cls:String(e.className), tag:e.tagName, bl:c.borderLeftWidth+' '+c.borderLeftColor });
  }
  return { bars: out.bars.slice(0,20), lefts: out.lefts.slice(0,10) };
});
console.log(JSON.stringify(s,null,1));
await b.close();
