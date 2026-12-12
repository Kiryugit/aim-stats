import { createRequire } from 'module';
const require = createRequire('F:/Manus/aim/evxl-dashboard-rust/package.json');
const { chromium } = require('playwright-core');
const b = await chromium.launch({ channel:'chrome', headless:true });
const ctx = await b.newContext({ viewport:{width:1600,height:1000} });
const p = await ctx.newPage();
await p.goto('http://127.0.0.1:8098/?g2='+Date.now(),{waitUntil:'load'});
await p.waitForSelector('#wl-owner',{timeout:15000}).catch(()=>{});
await p.click('#wl-owner').catch(()=>{});
await p.waitForTimeout(6000);
const s=await p.evaluate(()=>{
 const ids=['.identity','.screen-hd','.panel','.section-title'];
 const out={};
 for(const sel of ids){const el=document.querySelector(sel);if(!el){out[sel]=null;continue;}const c=getComputedStyle(el);const b=getComputedStyle(el,'::after');out[sel]={borderBottom:c.borderBottomColor,bgi:c.backgroundImage.slice(0,60),after:{content:b.content,bgi:b.backgroundImage.slice(0,80),bg:b.backgroundColor,w:b.width,h:b.height,disp:b.display}};}
 return out;
});
console.log(JSON.stringify(s,null,1));
await b.close();
