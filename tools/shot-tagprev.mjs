import { createRequire } from 'node:module';
const require = createRequire('F:/Manus/aim/evxl-dashboard-rust/package.json');
const { chromium } = require('playwright-core');
const b = await chromium.launch({ executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe', headless:true });
const p = await (await b.newContext({viewport:{width:1600,height:340}})).newPage();
await p.goto('file:///F:/Manus/aim/evxl-dashboard/shots/tag-preview.html');
await new Promise(r=>setTimeout(r,600));
const st = await p.evaluate(()=>{
  const t=document.querySelector('.tr-row .tags');
  const cs=getComputedStyle(t);
  return {display:cs.display, width:t.clientWidth, scrollW:t.scrollWidth, overflow:cs.overflowX, h:cs.height, tagW:[...t.children].map(c=>c.getBoundingClientRect().width)};
});
console.log(JSON.stringify(st));
await p.screenshot({path:'shots/tag-preview.png'});
await b.close();

