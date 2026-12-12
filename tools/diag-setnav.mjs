import { createRequire } from 'module';
const require = createRequire('F:/Manus/aim/evxl-dashboard-rust/package.json');
const { chromium } = require('playwright-core');
const b = await chromium.launch({ channel:'chrome', headless:true });
const ctx = await b.newContext({ viewport:{width:1600,height:1000} });
const p = await ctx.newPage();
await p.goto('http://127.0.0.1:8098/?z='+Date.now(),{waitUntil:'load'});
await p.waitForSelector('#wl-owner',{timeout:15000}).catch(()=>{});
await p.click('#wl-owner').catch(()=>{});
await p.waitForTimeout(6000);
await p.evaluate(()=>{document.querySelector('.tab[data-screen="settings"]')?.click()});
await p.waitForTimeout(1200);
const s=await p.evaluate(()=>{
  const el=[...document.querySelectorAll('.set-nav-i')].find(e=>e.classList.contains('is-on'));
  const cs=el?getComputedStyle(el):null;
  const sheets=[...document.styleSheets].map(x=>x.href||'inline');
  const hits=[];
  for(const sh of document.styleSheets){try{for(const r of sh.cssRules){if(r.selectorText&&r.selectorText.includes('set-nav-i'))hits.push({href:sh.href.split('/').pop(),sel:r.selectorText, bg:r.style.background, bd:r.style.border, bs:r.style.boxShadow, radius:r.style.borderRadius, imp:r.style.getPropertyPriority('background')});}}catch(e){}}
  return {cls:el?.className, bg:cs?.backgroundColor, border:cs?.borderColor, shadow:cs?.boxShadow.slice(0,50), radius:cs?.borderRadius, sheets, hits:hits.slice(0,12)};
});
console.log(JSON.stringify(s,null,1));
await b.close();
