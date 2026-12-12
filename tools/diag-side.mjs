import { createRequire } from 'module';
const require = createRequire('F:/Manus/aim/evxl-dashboard-rust/package.json');
const { chromium } = require('playwright-core');
const browser = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--disable-gpu'] });
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
await page.goto('http://127.0.0.1:8098/', { waitUntil: 'load' });
await page.waitForTimeout(800);
await page.evaluate(() => new Promise((res) => {
  if (window.EVXL_SNAPSHOT) return res(1);
  const s = document.createElement('script'); s.src = 'data/snapshot.js'; s.onload = () => res(1); document.body.appendChild(s);
}));
await page.waitForTimeout(250);
await page.evaluate(() => document.getElementById('wl-owner')?.click());
await page.waitForTimeout(1200);
const out = await page.evaluate(() => {
  const ids = ['btn-launch', 'btn-share', 'btn-refresh', 'btn-download', 'live'];
  const r = {};
  for (const id of ids) {
    const el = document.getElementById(id);
    if (!el) { r[id] = 'missing'; continue; }
    const s = getComputedStyle(el);
    r[id] = { radius: s.borderRadius, pad: s.padding, w: Math.round(el.getBoundingClientRect().width), fs: s.fontSize, td: s.textDecorationLine };
  }
  const acts = document.getElementById('side-acts');
  r.acts = { radius: getComputedStyle(acts).borderRadius, w: Math.round(acts.getBoundingClientRect().width), h: Math.round(acts.getBoundingClientRect().height) };
  r.sideW = Math.round(document.querySelector('.sidebar').getBoundingClientRect().width);
  r.downloadText = document.getElementById('btn-download').textContent.trim();
  return r;
});
console.log(JSON.stringify(out, null, 1));
await browser.close();
