import { createRequire } from 'module';
const require = createRequire('F:/Manus/aim/evxl-dashboard-rust/package.json');
const { chromium } = require('playwright-core');
const b = await chromium.launch({ channel:'chrome', headless:true });
const ctx = await b.newContext({ viewport:{width:1600,height:1000} });
const p = await ctx.newPage();
await p.goto('http://127.0.0.1:8098/?v='+Date.now(),{waitUntil:'load'});
await p.waitForSelector('#wl-owner',{timeout:15000}).catch(()=>{});
await p.click('#wl-owner').catch(()=>{});
await p.waitForSelector('.identity .name',{timeout:20000}).catch(()=>{});
await p.waitForTimeout(2400);
await p.evaluate(()=>document.getElementById('tab-history')?.click());
await p.waitForTimeout(900);
const s = await p.evaluate(() => {
  const t = document.querySelector('#scr-history .hist-card .panel-title');
  const out = {};
  for (const ps of ['::before','::after']) { const c=getComputedStyle(t, ps); out[ps]={content:c.content, bg:c.backgroundColor, bi:c.backgroundImage.slice(0,60), w:c.width,h:c.height,left:c.left,top:c.top}; }
  const bEl = t.querySelector('b'); const bc = getComputedStyle(bEl);
  out.b = { color: bc.color, bg: bc.backgroundColor, bi: bc.backgroundImage.slice(0,60) };
  out.title = {padding: getComputedStyle(t).padding, border: getComputedStyle(t).borderLeft};
  return out;
});
console.log(JSON.stringify(s,null,1));
await b.close();
