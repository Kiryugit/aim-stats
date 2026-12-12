import { createRequire } from 'node:module';
const require = createRequire('F:/Manus/aim/evxl-dashboard-rust/package.json');
const { chromium } = require('playwright-core');
const b = await chromium.launch({ executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe', headless:true });
const p = await (await b.newContext({viewport:{width:800,height:420}})).newPage();
await p.goto('file:///F:/Manus/aim/evxl-dashboard/shots/niche-preview.html');
await new Promise(r=>setTimeout(r,500));
const st = await p.evaluate(()=>{
  const rows=[...document.querySelectorAll('.niche-row')];
  return {rows:rows.length, h:rows.map(r=>Math.round(r.getBoundingClientRect().height)), panel:Math.round(document.querySelector('.panel').getBoundingClientRect().height)};
});
console.log(JSON.stringify(st));
await p.screenshot({path:'shots/niche-preview.png'});
await b.close();
