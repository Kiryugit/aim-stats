import { createRequire } from 'module';
const require = createRequire('F:/Manus/aim/evxl-dashboard-rust/package.json');
const { chromium } = require('playwright-core');
const browser = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--disable-gpu'] });
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
await page.goto('http://127.0.0.1:8098/', { waitUntil: 'load' });
await page.waitForTimeout(800);
await page.evaluate(() => new Promise((res) => {
  if (window.EVXL_SNAPSHOT) return res(1);
  const s = document.createElement('script'); s.src = 'data/snapshot.js'; s.onload = () => res(1); s.onerror = () => res(0); document.head.appendChild(s);
}));
await page.waitForTimeout(300);
await page.evaluate(() => document.getElementById('wl-owner')?.click());
await page.waitForSelector('#scr-overview .niche-panel', { timeout: 25000 }).catch(() => {});
await page.waitForTimeout(800);
const out = await page.evaluate(() => {
  const st = window.__EVXL_TEST__.state;
  const rows = (st.results && st.results.rows) || [];
  const fam = rows.filter((r) => r.name && r.name.indexOf('Angelic') >= 0);
  return {
    rowCount: rows.length,
    rowKeys: rows[0] ? Object.keys(rows[0]) : [],
    sample: rows[0],
    famCount: fam.length,
    fam: fam.map((r) => ({ n: r.name, rank: r.rank, top: r.topPercent, score: r.score }))
  };
});
console.log(JSON.stringify(out, null, 1).slice(0, 2500));
await browser.close();
