import { createRequire } from 'module';
const require = createRequire('F:/Manus/aim/evxl-dashboard-rust/package.json');
const { chromium } = require('playwright-core');
const b = await chromium.launch({ channel:'chrome', headless:true });
const ctx = await b.newContext({ viewport:{width:1600,height:1000} });
const p = await ctx.newPage();
await p.goto('http://127.0.0.1:8098/?q='+Date.now(),{waitUntil:'load'});
await p.waitForSelector('#wl-owner',{timeout:15000}).catch(()=>{});
await p.click('#wl-owner').catch(()=>{});
await p.waitForTimeout(6000);
const s=await p.evaluate(()=>{
 const pick=(el)=>{if(!el)return null;const c=getComputedStyle(el);return {cls:el.className,bg:c.backgroundColor,bgi:c.backgroundImage.slice(0,160),bs:c.boxShadow.slice(0,100),bd:c.borderColor,rad:c.borderRadius,fil:c.filter}};
 const tab=document.querySelector('.sidebar .tab.is-active');
 const tabs=[...document.querySelectorAll('.sidebar .tab')].map(e=>({t:e.textContent.trim().slice(0,8),cls:e.className,bgi:getComputedStyle(e).backgroundImage.slice(0,80)}));
 const lead=document.querySelector('.hero-card.is-lead')||document.querySelector('.hero-card');
 return {tab:pick(tab),tabs,lead:pick(lead),leadBefore:lead?{bgi:getComputedStyle(lead,'::before').backgroundImage.slice(0,120),bg:getComputedStyle(lead,'::before').backgroundColor,fil:getComputedStyle(lead,'::before').filter,disp:getComputedStyle(lead,'::before').display}:null,leadAfter:lead?{bgi:getComputedStyle(lead,'::after').backgroundImage.slice(0,120),bg:getComputedStyle(lead,'::after').backgroundColor,fil:getComputedStyle(lead,'::after').filter,disp:getComputedStyle(lead,'::after').display}:null};
});
console.log(JSON.stringify(s,null,1));
await b.close();
