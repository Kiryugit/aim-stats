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
const keys = ['grain','sweep','orbs','grid','scan','frame','vertical','letterbox'];
const SEL = {grain:'.grain',sweep:'.sweep',orbs:'.orb',grid:'.bg-grid',scan:'.scanline,.scan,#scan',frame:'.frame',vertical:'.vertical',letterbox:'.letterbox,.bottombar'};
const snap = async (k) => p.evaluate((s)=>{const e=document.querySelector(s); if(!e) return null; const c=getComputedStyle(e); return {d:c.display,v:c.visibility,o:c.opacity};}, SEL[k]);
for (const k of keys) {
  const before = await snap(k);
  await p.evaluate((key)=>{const el=document.getElementById('fx-'+key); if(el){el.checked=!el.checked; el.dispatchEvent(new Event('change',{bubbles:true}));}}, k);
  await new Promise(r=>setTimeout(r,160));
  const after = await snap(k);
  const bodyCls = await p.evaluate(()=>document.body.className.split(' ').filter(x=>x.startsWith('no-')).join(','));
  const diff = JSON.stringify(before)!==JSON.stringify(after);
  console.log(`${k.padEnd(10)} element=${before?'yes':'NO '}  changed=${diff?'YES':'no '}  before=${JSON.stringify(before)} after=${JSON.stringify(after)}  bodyNo=${bodyCls}`);
  if (before && JSON.stringify(before)!==JSON.stringify(after)) { /* 复原 */ await p.evaluate((key)=>{const el=document.getElementById('fx-'+key); if(el){el.checked=!el.checked; el.dispatchEvent(new Event('change',{bubbles:true}));}}, k); await new Promise(r=>setTimeout(r,120)); }
}
await b.close();
