import { createRequire } from 'module';
const require = createRequire('F:/Manus/aim/evxl-dashboard-rust/package.json');
const { chromium } = require('playwright-core');
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
const p = await b.newPage({ viewport: { width: 1600, height: 1000 } });
await p.route('**/*', (route) => { const u = route.request().url(); if (u.startsWith('http://127.0.0.1:8098') || u.startsWith('data:')) route.continue(); else route.abort(); });
await p.goto('http://127.0.0.1:8098/', { waitUntil: 'load' });
await p.waitForTimeout(600);
await p.evaluate(() => new Promise((res) => { if (window.EVXL_SNAPSHOT) return res(1); const s = document.createElement('script'); s.src = 'data/snapshot.js'; s.onload = () => res(1); document.body.appendChild(s); }));
await p.waitForTimeout(200);
await p.evaluate(() => document.getElementById('wl-owner')?.click());
await p.waitForTimeout(2500);
for (const t of ['overview','skills','results','train','history','rankings']) {
  await p.evaluate((x) => document.getElementById('tab-'+x)?.click(), t);
  await p.waitForTimeout(700);
  await p.screenshot({ path: `shots/pre-${t}.png` });
}
await p.evaluate(() => document.getElementById('btn-settings')?.click());
await p.waitForTimeout(700);
await p.screenshot({ path: 'shots/pre-settings.png' });
await b.close();
