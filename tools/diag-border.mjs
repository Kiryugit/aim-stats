import { createRequire } from 'node:module';
const require = createRequire('F:/Manus/aim/evxl-dashboard-rust/package.json');
const { chromium } = require('playwright-core');
const b = await chromium.launch({ executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe', headless:true });
const p = await (await b.newContext({viewport:{width:1440,height:900}})).newPage();
await p.goto('http://127.0.0.1:8098/', {waitUntil:'domcontentloaded'});
await new Promise(r=>setTimeout(r,1500));
await p.evaluate(()=>document.getElementById('btn-settings')?.click());
await new Promise(r=>setTimeout(r,600));
const d = await p.evaluate(()=>{
  const g=e=>{const c=getComputedStyle(e);return {border:c.border,outline:c.outline,shadow:c.boxShadow.slice(0,80),bg:c.backgroundColor};};
  return {page:g(document.querySelector('.set-page')), scr:g(document.getElementById('scr-settings')), main:g(document.getElementById('main')), cols:g(document.querySelector('.set-cols'))};
});
console.log(JSON.stringify(d,null,1));
await p.screenshot({path:'shots/set-1440b.png'});
await b.close();
