import { createRequire } from 'module';
const require = createRequire('F:/Manus/aim/evxl-dashboard-rust/package.json');
const { chromium } = require('playwright-core');
const b = await chromium.launch({ channel:'chrome', headless:true });
const ctx = await b.newContext({ viewport:{width:1600,height:1000} });
const p = await ctx.newPage();
await p.goto('http://127.0.0.1:8098/?rad3='+Date.now(),{waitUntil:'load'});
await p.waitForSelector('#wl-owner',{timeout:15000}).catch(()=>{});
await p.click('#wl-owner').catch(()=>{});
await p.waitForTimeout(6000);
await p.evaluate(()=>{const t=[...document.querySelectorAll('.tab')].find(e=>e.textContent.includes('训练'));t?.click()});
await p.waitForTimeout(2500);
const s=await p.evaluate(()=>{
 return [...document.querySelectorAll('svg')].map((svg,i)=>({i,parent:svg.parentElement?.className, screen:svg.closest('.screen')?.id, n:svg.querySelectorAll('*').length, cls:[...svg.querySelectorAll('[class]')].slice(0,8).map(e=>e.tagName+'.'+e.getAttribute('class'))})).slice(0,20);
});
console.log(JSON.stringify(s,null,1));
await b.close();
