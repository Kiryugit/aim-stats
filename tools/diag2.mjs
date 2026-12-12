import { createRequire } from 'node:module';
const require = createRequire('F:/Manus/aim/evxl-dashboard-rust/package.json');
const { chromium } = require('playwright-core');
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
const p = await ctx.newPage();
await p.goto('http://127.0.0.1:8099/', { waitUntil: 'domcontentloaded' });
const w = await p.evaluate(() => {
  const arr = [{playerId:'76561198204010675',name:'KiryuZ',vanity:'KiryuZ'},{playerId:'76561198320332604',name:'Koslp',vanity:'Koslp'}];
  localStorage.setItem('evxl.accounts.v1', JSON.stringify(arr));
  return { wrote: localStorage.getItem('evxl.accounts.v1'), origin: location.origin };
});
console.log('WRITE', JSON.stringify(w));
await p.reload({ waitUntil: 'domcontentloaded' });
await new Promise(r => setTimeout(r, 1500));
const r2 = await p.evaluate(() => ({
  back: localStorage.getItem('evxl.accounts.v1'),
  rows: document.querySelectorAll('#dbg-accounts .acct').length,
  html: (document.getElementById('dbg-accounts')||{}).innerHTML?.slice(0,200),
  hash: location.hash,
}));
console.log('AFTER', JSON.stringify(r2));
await b.close();
