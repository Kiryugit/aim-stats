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
await p.evaluate(()=>document.getElementById('tab-skills')?.click());
await p.waitForTimeout(800);
const s = await p.evaluate(() => {
  const t = [...document.querySelectorAll('#scr-skills *')].find(e=>e.textContent.trim()==='静态点击' && e.parentElement && e.parentElement.textContent.includes('#594'));
  let row = t; for (let i=0;i<4 && row;i++) row = row.parentElement;
  const html = row ? row.outerHTML.slice(0,900) : null;
  const samples=[]; for (const e of document.querySelectorAll('#scr-skills *')) { const c=getComputedStyle(e); const r=e.getBoundingClientRect(); if (r.height>1&&r.height<7&&r.width>30) samples.push({cls:String(e.className),tag:e.tagName,bg:c.backgroundColor,img:c.backgroundImage.slice(0,60),w:Math.round(r.width),h:+r.height.toFixed(1)}); }
  return {html, samples:samples.slice(0,10)};
});
console.log(JSON.stringify(s,null,1).slice(0,3500));
await b.close();
