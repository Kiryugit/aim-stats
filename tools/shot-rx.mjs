import { createRequire } from 'node:module';
const require = createRequire('F:/Manus/aim/evxl-dashboard-rust/package.json');
const { chromium } = require('playwright-core');
const b = await chromium.launch({ executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe', headless:true });
const p = await (await b.newContext({viewport:{width:1440,height:520}})).newPage();
await p.goto('file:///F:/Manus/aim/evxl-dashboard/shots/rx-preview.html');
await new Promise(r=>setTimeout(r,600));
const st = await p.evaluate(()=>{
  const rows=[...document.querySelectorAll('.rx-row')];
  return {cols:getComputedStyle(document.querySelector('.rx-body')).gridTemplateColumns, rowH:rows.map(r=>Math.round(r.getBoundingClientRect().height))};
});
console.log(JSON.stringify(st));
await p.screenshot({path:'shots/rx-preview.png'});
await b.close();
