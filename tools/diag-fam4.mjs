import { createRequire } from 'module';
const require = createRequire('F:/Manus/aim/evxl-dashboard-rust/package.json');
const { chromium } = require('playwright-core');
const browser = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--disable-gpu'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
await page.goto('http://127.0.0.1:8098/', { waitUntil: 'load' });
await page.waitForTimeout(700);
await page.evaluate(() => new Promise((res) => {
  if (window.EVXL_SNAPSHOT) return res(1);
  const s = document.createElement('script'); s.src = 'data/snapshot.js'; s.onload = () => res(1); document.head.appendChild(s);
}));
await page.waitForTimeout(250);
await page.evaluate(() => document.getElementById('wl-owner')?.click());
await page.waitForSelector('#scr-overview .niche-fam', { timeout: 25000 });
await page.waitForTimeout(600);
const info = await page.evaluate(() => {
  const st = window.__EVXL_TEST__.state;
  const m = st.meta || {};
  const out = { metaKeys: Object.keys(m) };
  for (const k of Object.keys(m)) {
    const v = m[k];
    if (Array.isArray(v)) out['meta.' + k] = { len: v.length, sample: v[0] };
    else if (v && typeof v === 'object') out['meta.' + k] = { keys: Object.keys(v).slice(0, 8) };
  }
  const p = st.player;
  out.fam = p.highlights.bestFamily;
  // 全量 snapshot 里可能带 family 字典
  const snap = window.EVXL_SNAPSHOT || {};
  out.snapKeys = Object.keys(snap);
  out.benchKeys = snap.bench ? Object.keys(snap.bench).slice(0, 8) : null;
  return out;
});
console.log(JSON.stringify(info, null, 1).slice(0, 3500));
await browser.close();
