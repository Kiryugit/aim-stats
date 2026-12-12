import { createRequire } from 'node:module';
const require = createRequire('F:/Manus/aim/evxl-dashboard-rust/package.json');
const { chromium } = require('playwright-core');
const b = await chromium.launch({ executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe', headless:true });
const p = await (await b.newContext({viewport:{width:1600,height:340}})).newPage();
await p.goto('file:///F:/Manus/aim/evxl-dashboard/shots/tag-preview.html');
await new Promise(r=>setTimeout(r,600));
const st = await p.evaluate(()=>{
  const t=document.querySelector('.tr-row .tags'); const cs=getComputedStyle(t);
  const r=t.getBoundingClientRect();
  return {display:cs.display, wrap:cs.flexWrap, w:Math.round(r.width), h:Math.round(r.height), scrollW:t.scrollWidth, clientW:t.clientWidth};
});
console.log(JSON.stringify(st));
await p.screenshot({path:'shots/tag-preview-narrow.png'});
await b.close();
