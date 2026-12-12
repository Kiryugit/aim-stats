import { createRequire } from 'module';
const require = createRequire('F:/Manus/aim/evxl-dashboard-rust/package.json');
const { chromium } = require('playwright-core');
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
const p = await b.newPage({ viewport: { width: 1600, height: 1000 } });
p.on('console', m => { if (m.type()==='error') console.log('ERR '+m.text()); });
await p.goto('http://127.0.0.1:8098/', { waitUntil: 'load' });
await p.waitForTimeout(800);
console.log('snap before ' + await p.evaluate(() => typeof window.EVXL_SNAPSHOT));
await p.evaluate(() => new Promise((res) => { if (window.EVXL_SNAPSHOT) return res(1); const s = document.createElement('script'); s.src = 'data/snapshot.js'; s.onload = () => res(1); document.body.appendChild(s); }));
await p.waitForTimeout(300);
console.log('snap after ' + await p.evaluate(() => window.EVXL_SNAPSHOT ? Object.keys(window.EVXL_SNAPSHOT) : 'none'));
await p.evaluate(() => document.getElementById('wl-owner')?.click());
for (let i=0;i<8;i++){ await p.waitForTimeout(1000); const s = await p.evaluate(() => ({tab:document.body.dataset.tab||'', load:!!document.querySelector('.loading'), txt:(document.querySelector('#scr-overview')?.innerText||'').slice(0,40)})); console.log(i, JSON.stringify(s)); }
await p.screenshot({ path: 'shots/pre-overview2.png' });
await b.close();
