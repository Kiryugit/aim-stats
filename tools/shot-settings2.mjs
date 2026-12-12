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
const names = ['账号','导出','外观与操作','后台与托盘','数据','更多'];
for (const n of names) {
  await p.evaluate((name)=>{ const el=[...document.querySelectorAll('#set-nav .set-nav-i')].find(x=>x.textContent.includes(name)); el?.click(); }, n);
  await p.waitForTimeout(400);
  await p.screenshot({ path: 'shots/u2-set-'+n+'.png' });
}
console.log('ok');
await b.close();
