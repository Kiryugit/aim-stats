import { createRequire } from 'module';
const require = createRequire('F:/Manus/aim/evxl-dashboard-rust/package.json');
const { chromium } = require('playwright-core');
const b = await chromium.launch({ channel:'chrome', headless:true });
const ctx = await b.newContext({ viewport:{width:1600,height:1000} });
const p = await ctx.newPage();
await p.goto('http://127.0.0.1:8098/?u='+Date.now(),{waitUntil:'load'});
await p.waitForSelector('#wl-owner',{timeout:15000}).catch(()=>{});
await p.click('#wl-owner').catch(()=>{});
await p.waitForTimeout(6000);
await p.evaluate(()=>{const t=[...document.querySelectorAll('.tab')].find(e=>e.textContent.includes('排行'));t?.click()});
await p.waitForTimeout(1200);
const s=await p.evaluate(()=>{
 const out=[];
 for(const x of [224,229,236,250,265]){
  const el=document.elementFromPoint(x,179);const c=el?getComputedStyle(el):null;
  out.push({x,el:el?.tagName+'.'+el?.className,txt:el?.textContent.trim().slice(0,10),color:c?.color,bgi:c?.backgroundImage.slice(0,60)});
 }
 const pos=document.querySelector('.lb-pos'); const cb=getComputedStyle(pos,'::before');
 return {out,posBefore:{content:cb.content,w:cb.width,h:cb.height,bgi:cb.backgroundImage.slice(0,80),mask:cb.maskImage?.slice(0,40),color:cb.color}};
});
console.log(JSON.stringify(s,null,1));
await b.close();
