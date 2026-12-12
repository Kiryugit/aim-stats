import { createRequire } from 'module';
const require = createRequire('F:/Manus/aim/evxl-dashboard-rust/package.json');
const { chromium } = require('playwright-core');
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
const p = await b.newPage({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: 2 });
const errs = []; p.on('pageerror', e => errs.push(String(e))); p.on('console', m => { if (m.type() === 'error') errs.push('console:' + m.text()); });
await p.goto('http://127.0.0.1:8098/', { waitUntil: 'load' });
await p.waitForTimeout(500);
await p.evaluate(() => new Promise((res) => { if (window.EVXL_SNAPSHOT) return res(1); const s = document.createElement('script'); s.src = 'data/snapshot.js'; s.onload = () => res(1); document.body.appendChild(s); }));
await p.waitForTimeout(300);
await p.evaluate(() => document.getElementById('wl-owner')?.click());
await p.waitForTimeout(1000);
await p.evaluate(() => document.getElementById('btn-settings')?.click());
await p.waitForTimeout(800);
await p.evaluate(() => document.querySelector('#set-nav [data-goto="bg"]')?.click());
await p.waitForTimeout(400);
const st = await p.evaluate(() => ({
  hasSfxCard: !!document.getElementById('sfx-on'),
  nav: document.querySelector('#set-nav .is-on')?.textContent,
  groups: [...document.querySelectorAll('#set-bg .set-card')].length,
  kicker: !!document.querySelector('.set-kicker'),
  ver: document.querySelector('meta[name="evxl-version"]')?.content
}));
console.log(JSON.stringify(st));
await p.locator('#scr-settings').screenshot({ path: 'shots/set-noise-bg.png' });
console.log('ERRORS ' + (errs.length ? errs.join(' | ') : 'none'));
await b.close();
