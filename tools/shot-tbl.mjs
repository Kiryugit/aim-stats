import { createRequire } from 'node:module';
const require = createRequire('F:/Manus/aim/evxl-dashboard-rust/package.json');
const { chromium } = require('playwright-core');
const b = await chromium.launch({ executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe', headless:true });
const p = await (await b.newContext({viewport:{width:1000,height:400}})).newPage();
await p.goto('file:///F:/Manus/aim/evxl-dashboard/shots/tbl-preview.html');
await new Promise(r=>setTimeout(r,500));
const st = await p.evaluate(()=>{
  const tr=document.querySelector('.tbl.is-top tbody tr');
  return [...tr.children].map(td=>Math.round(td.getBoundingClientRect().width));
});
console.log('列宽', JSON.stringify(st));
await p.screenshot({path:'shots/tbl-preview.png'});
await b.close();
