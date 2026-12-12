import { createRequire } from 'module';
const require = createRequire('F:/Manus/aim/evxl-dashboard-rust/package.json');
const { chromium } = require('playwright-core');
const b = await chromium.launch({ channel:'chrome', headless:true });
const ctx = await b.newContext({ viewport:{width:1600,height:1000} });
const p = await ctx.newPage();
await p.goto('http://127.0.0.1:8098/?v2='+Date.now(),{waitUntil:'load'});
await p.waitForSelector('#wl-owner',{timeout:15000}).catch(()=>{});
await p.click('#wl-owner').catch(()=>{});
await p.waitForTimeout(5000);
const s=await p.evaluate(()=>{
 const t=document.querySelector('.sidebar .tab.is-active');const c=getComputedStyle(t);
 const l=document.querySelector('.hero-card.is-lead');const cl=l?getComputedStyle(l):null;
 return {tab:{bg:c.backgroundColor,bgi:c.backgroundImage.slice(0,60),bs:c.boxShadow,rad:c.borderRadius},lead:cl?{bg:cl.backgroundColor,bd:cl.borderColor,pad:cl.paddingTop}:null};
});
console.log(JSON.stringify(s,null,1));
await b.close();
