import { createRequire } from 'module';
const require = createRequire('F:/Manus/aim/evxl-dashboard-rust/package.json');
const { chromium } = require('playwright-core');
const b = await chromium.launch({ channel:'chrome', headless:true });
const ctx = await b.newContext({ viewport:{width:1600,height:1000}, deviceScaleFactor:1.5, colorScheme:'dark' });
const p = await ctx.newPage();
await p.goto('http://127.0.0.1:8098/?v='+Date.now(),{waitUntil:'load'});
await p.waitForSelector('#wl-owner',{timeout:15000}).catch(()=>{});
await p.click('#wl-owner').catch(()=>{});
await p.waitForSelector('.identity .name',{timeout:20000}).catch(()=>{});
await p.waitForTimeout(2500);
await p.evaluate(()=>document.getElementById('btn-settings')?.click());
await p.waitForTimeout(500);
const secs = await p.evaluate(()=>[...document.querySelectorAll('#set-nav .set-nav-i')].map(e=>({sec:e.dataset.sec, t:e.textContent.trim()})));
console.log(secs);
for (const s of secs) {
  await p.evaluate((sec)=>document.querySelector(`#set-nav .set-nav-i[data-sec="${sec}"]`)?.click(), s.sec);
  await p.waitForTimeout(350);
  await p.screenshot({ path: 'shots/u2-set-'+s.sec+'.png' });
}
await b.close();
