import { createRequire } from 'module';
const require = createRequire('F:/Manus/aim/evxl-dashboard-rust/package.json');
const { chromium } = require('playwright-core');
const b = await chromium.launch({ channel:'chrome', headless:true });
const ctx = await b.newContext({ viewport:{width:1600,height:1000} });
const p = await ctx.newPage();
await p.goto('http://127.0.0.1:8098/?y='+Date.now(),{waitUntil:'load'});
await p.waitForSelector('#wl-owner',{timeout:15000}).catch(()=>{});
await p.click('#wl-owner').catch(()=>{});
await p.waitForTimeout(6000);
await p.evaluate(()=>{const t=[...document.querySelectorAll('.tab')].find(e=>e.textContent.includes('排行'));t?.click()});
await p.waitForTimeout(1500);
const s=await p.evaluate(()=>{
 const host=document.querySelector('.lb-live')||document.querySelector('#scr-rankings');
 const rows=[...document.querySelectorAll('.lb-row')].slice(0,3);
 return rows.map(r=>({tag:r.tagName,cls:r.className,parent:r.parentElement.className,prev:r.previousElementSibling?.className,outer:r.outerHTML.slice(0,220)}));
});
console.log(JSON.stringify(s,null,1));
await b.close();
