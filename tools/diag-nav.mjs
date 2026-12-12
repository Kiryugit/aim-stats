import { createRequire } from 'node:module';
const require = createRequire('F:/Manus/aim/evxl-dashboard-rust/package.json');
const { chromium } = require('playwright-core');
const b = await chromium.launch({ executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe', headless:true });
const p = await (await b.newContext({viewport:{width:1440,height:900}})).newPage();
await p.goto('http://127.0.0.1:8098/', {waitUntil:'domcontentloaded'});
await p.evaluate(()=>{localStorage.setItem('evxl.accounts.v1',JSON.stringify([{playerId:'76561198204010675',name:'KiryuZ',vanity:'KiryuZ'}]));localStorage.setItem('evxl.cfg.v1',JSON.stringify({playerId:'76561198204010675'}));});
await p.reload({waitUntil:'domcontentloaded'});
await new Promise(r=>setTimeout(r,1500));
await p.evaluate(()=>document.getElementById('btn-settings')?.click());
await new Promise(r=>setTimeout(r,600));
const d = await p.evaluate(()=>{
  const nav = document.getElementById('set-nav');
  const cs = getComputedStyle(nav);
  const items = [...nav.querySelectorAll('.set-nav-i')].map(b=>{const r=b.getBoundingClientRect();const c=getComputedStyle(b);return {t:b.textContent.trim().slice(0,8),disp:c.display,vis:c.visibility,w:Math.round(r.width),h:Math.round(r.height),x:Math.round(r.x),y:Math.round(r.y),op:c.opacity};});
  return {navDisplay:cs.display, dir:cs.flexDirection, navW:Math.round(nav.getBoundingClientRect().width), navH:Math.round(nav.getBoundingClientRect().height), items};
});
console.log(JSON.stringify(d,null,1));
await b.close();
