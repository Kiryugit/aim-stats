import { createRequire } from 'module';
const require = createRequire('F:/Manus/aim/evxl-dashboard-rust/package.json');
const { chromium } = require('playwright-core');
const b = await chromium.launch({ channel:'chrome', headless:true });
for (const w of [1280, 1024]) {
  const ctx = await b.newContext({ viewport:{width:w,height:800}, deviceScaleFactor:1.25, colorScheme:'dark' });
  const p = await ctx.newPage();
  await p.goto('http://127.0.0.1:8098/?n='+Date.now(),{waitUntil:'load'});
  await p.waitForSelector('#wl-owner',{timeout:15000}).catch(()=>{});
  await p.click('#wl-owner').catch(()=>{});
  await p.waitForTimeout(5000);
  await p.screenshot({path:`shots/u3-ov-${w}.png`});
  await p.evaluate(()=>document.getElementById('btn-settings')?.click());
  await p.waitForTimeout(600);
  await p.screenshot({path:`shots/u3-set-${w}.png`});
  await ctx.close();
}
console.log('ok');
await b.close();
