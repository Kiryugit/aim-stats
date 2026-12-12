import { createRequire } from 'module';
const require = createRequire('F:/Manus/aim/evxl-dashboard-rust/package.json');
const { chromium } = require('playwright-core');
const b = await chromium.launch({ channel:'chrome', headless:true });
const ctx = await b.newContext({ viewport:{width:1600,height:1000} });
const p = await ctx.newPage();
await p.goto('http://127.0.0.1:8098/?g='+Date.now(),{waitUntil:'load'});
await p.waitForSelector('#wl-owner',{timeout:15000}).catch(()=>{});
await p.click('#wl-owner').catch(()=>{});
await p.waitForTimeout(6000);
const s=await p.evaluate(()=>{
 const out=[];
 for(const el of document.querySelectorAll('#scr-overview *')){
  const c=getComputedStyle(el);
  if(c.backgroundImage.includes('gradient')) out.push({cls:el.className?.toString().slice(0,40),bgi:c.backgroundImage.slice(0,70)});
  if(out.length>14)break;
 }
 return out;
});
console.log(JSON.stringify(s,null,1));
await b.close();
