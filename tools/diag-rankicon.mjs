import { createRequire } from 'module';
const require = createRequire('F:/Manus/aim/evxl-dashboard-rust/package.json');
const { chromium } = require('playwright-core');
const b = await chromium.launch({ channel:'chrome', headless:true });
const ctx = await b.newContext({ viewport:{width:1600,height:1000} });
const p = await ctx.newPage();
await p.goto('http://127.0.0.1:8098/?r='+Date.now(),{waitUntil:'load'});
await p.waitForSelector('#wl-owner',{timeout:15000}).catch(()=>{});
await p.click('#wl-owner').catch(()=>{});
await p.waitForTimeout(6000);
await p.evaluate(()=>{const t=[...document.querySelectorAll('.tab')].find(e=>e.textContent.includes('排行'));t?.click()});
await p.waitForTimeout(1500);
const s=await p.evaluate(()=>{
 const row=document.querySelector('.lb-row');
 return row?[...row.querySelectorAll('*')].slice(0,10).map(e=>({tag:e.tagName,cls:e.getAttribute('class'),txt:e.textContent.trim().slice(0,12),color:getComputedStyle(e).color,fill:getComputedStyle(e).fill})):null;
});
console.log(JSON.stringify(s,null,1));
await b.close();
