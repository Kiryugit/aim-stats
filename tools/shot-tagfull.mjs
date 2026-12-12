import { createRequire } from 'node:module';
const require = createRequire('F:/Manus/aim/evxl-dashboard-rust/package.json');
const { chromium } = require('playwright-core');
const b = await chromium.launch({ executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe', headless:true });
for (const w of [1440, 1280]) {
  const p = await (await b.newContext({viewport:{width:w,height:400}})).newPage();
  await p.goto('file:///F:/Manus/aim/evxl-dashboard/shots/tag-full.html');
  await new Promise(r=>setTimeout(r,500));
  const st = await p.evaluate(()=>{
    return [...document.querySelectorAll('.tr-row')].map(r=>{
      const t=r.querySelector('.tags');
      return {rowH:Math.round(r.getBoundingClientRect().height), tagsW:Math.round(t.getBoundingClientRect().width), scrollW:t.scrollWidth, tagsH:Math.round(t.getBoundingClientRect().height)};
    });
  });
  console.log(w, JSON.stringify(st));
  await p.screenshot({path:`shots/tag-full-${w}.png`});
  await p.close();
}
await b.close();
