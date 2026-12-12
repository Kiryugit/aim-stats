import { createRequire } from 'module';
const require = createRequire('F:/Manus/aim/evxl-dashboard-rust/package.json');
const { chromium } = require('playwright-core');
const b = await chromium.launch({ channel: 'chrome', headless: true });
const ctx = await b.newContext({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: 1.5, colorScheme: 'dark' });
const p = await ctx.newPage();
p.on('console', m => { if (m.type() === 'error') console.log('ERR', m.text().slice(0,160)); });
await p.goto('http://127.0.0.1:8098/?v=' + Date.now(), { waitUntil: 'load', timeout: 30000 });
await p.waitForSelector('#wl-owner', { timeout: 15000 }).catch(()=>{});
await p.click('#wl-owner').catch(()=>{});
await p.waitForSelector('.identity .name', { timeout: 20000 }).catch(()=>{});
await p.waitForTimeout(3500);
const tabs = ['overview','skills','results','train','history','rankings'];
for (const t of tabs) {
  await p.evaluate((x)=>document.querySelector('#tab-'+x)?.click(), t);
  await p.waitForTimeout(900);
  await p.screenshot({ path: 'shots/u1-'+t+'.png' });
}
await p.evaluate(()=>document.getElementById('btn-settings')?.click());
await p.waitForTimeout(700);
await p.screenshot({ path: 'shots/u1-settings.png' });
console.log('done', await p.evaluate(()=>document.querySelector('.identity .name')?.textContent || 'no identity'));
await b.close();
