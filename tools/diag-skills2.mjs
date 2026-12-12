import { createRequire } from 'module';
const require = createRequire('F:/Manus/aim/evxl-dashboard-rust/package.json');
const { chromium } = require('playwright-core');
const b = await chromium.launch({ channel: 'chrome', headless: true });
const ctx = await b.newContext({ viewport:{width:1600,height:1000} });
const p = await ctx.newPage();
await p.goto('http://127.0.0.1:8098/?v='+Date.now(),{waitUntil:'load'});
await p.waitForSelector('#wl-owner',{timeout:15000}).catch(()=>{});
await p.click('#wl-owner').catch(()=>{});
await p.waitForSelector('.identity .name',{timeout:20000}).catch(()=>{});
await p.waitForTimeout(2500);
await p.evaluate(()=>document.getElementById('tab-skills')?.click());
await p.waitForTimeout(800);
const s = await p.evaluate(() => {
  const all = [...document.querySelectorAll('#scr-skills *')];
  const t = all.find(e => e.children.length===0 && e.textContent.trim()==='100%');
  const row = t ? t.closest('[class]') : null;
  const html = row ? row.parentElement.parentElement.outerHTML.slice(0,900) : null;
  const samples = [];
  for (const e of all) {
    const c=getComputedStyle(e); const r=e.getBoundingClientRect();
    if (r.height>1 && r.height<6 && r.width>40) samples.push({cls:String(e.className),tag:e.tagName,bg:c.backgroundColor,img:c.backgroundImage.slice(0,70),h:+r.height.toFixed(1),w:Math.round(r.width)});
  }
  return { html, samples: samples.slice(0,15) };
});
console.log(JSON.stringify(s,null,1).slice(0,4000));
await b.close();
