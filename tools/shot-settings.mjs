import { createRequire } from 'node:module';
const require = createRequire('F:/Manus/aim/evxl-dashboard-rust/package.json');
const { chromium } = require('playwright-core');
const b = await chromium.launch({ executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe', headless:true });
for (const [tag,w,h] of [['1440',1440,900],['390',390,844]]) {
  const p = await (await b.newContext({viewport:{width:w,height:h}, deviceScaleFactor:1})).newPage();
  await p.goto('http://127.0.0.1:8098/', {waitUntil:'domcontentloaded'});
  await p.evaluate(()=>{localStorage.setItem('evxl.accounts.v1',JSON.stringify([{playerId:'76561198204010675',name:'KiryuZ',vanity:'KiryuZ'},{playerId:'76561198320332604',name:'Koslp',vanity:'Koslp'}]));localStorage.setItem('evxl.cfg.v1',JSON.stringify({playerId:'76561198204010675'}));});
  await p.reload({waitUntil:'domcontentloaded'});
  await new Promise(r=>setTimeout(r,1500));
  await p.evaluate(()=>document.getElementById('btn-settings')?.click());
  await new Promise(r=>setTimeout(r,700));
  await p.screenshot({path:'shots/set-'+tag+'.png'});
  if (tag==='1440') {
    const m = await p.evaluate(()=>{
      const pg=document.querySelector('.set-page'), hd=document.querySelector('.set-hd'), nav=document.getElementById('set-nav'), cols=document.querySelector('.set-cols');
      const r=e=>{const b=e.getBoundingClientRect();return {x:Math.round(b.x),y:Math.round(b.y),w:Math.round(b.width),h:Math.round(b.height)};};
      return {page:r(pg),hd:r(hd),nav:r(nav),cols:r(cols),pageW:getComputedStyle(pg).maxWidth, colsTpl:getComputedStyle(cols).gridTemplateColumns};
    });
    console.log(JSON.stringify(m));
  }
}
await b.close();
