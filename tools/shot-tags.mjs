import { createRequire } from 'node:module';
const require = createRequire('F:/Manus/aim/evxl-dashboard-rust/package.json');
const { chromium } = require('playwright-core');
const b = await chromium.launch({ executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe', headless:true });
const p = await (await b.newContext({viewport:{width:1440,height:900}})).newPage();
await p.goto('http://127.0.0.1:8098/', {waitUntil:'domcontentloaded'});
await p.evaluate(()=>{localStorage.setItem('evxl.accounts.v1',JSON.stringify([{playerId:'76561198204010675',name:'KiryuZ',vanity:'KiryuZ'}]));localStorage.setItem('evxl.cfg.v1',JSON.stringify({playerId:'76561198204010675'}));});
await p.reload({waitUntil:'domcontentloaded'});
await new Promise(r=>setTimeout(r,1800));
await p.evaluate(()=>document.getElementById('tab-train')?.click());
await new Promise(r=>setTimeout(r,1200));
const st = await p.evaluate(()=>{
  const tags=[...document.querySelectorAll('#scr-train .tr-row .tags')];
  const over=tags.filter(t=>t.scrollWidth>t.clientWidth+1).length;
  const more=document.querySelectorAll('#scr-train .tag.is-more').length;
  return {rows:tags.length, overflow:over, more};
});
console.log('训练页标签', JSON.stringify(st));
const el = await p.$('#scr-train');
if (el) await el.screenshot({path:'shots/train-tags-1440.png'});
await b.close();


