import { createRequire } from 'module';
const require = createRequire('F:/Manus/aim/evxl-dashboard-rust/package.json');
const { chromium } = require('playwright-core');
const browser = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--disable-gpu'] });
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
await page.goto('http://127.0.0.1:8098/', { waitUntil: 'load' });
await page.waitForTimeout(800);
await page.evaluate(() => new Promise((res) => {
  if (window.EVXL_SNAPSHOT) return res(1);
  const s = document.createElement('script'); s.src = 'data/snapshot.js'; s.onload = () => res(1); document.head.appendChild(s);
}));
await page.waitForTimeout(250);
await page.evaluate(() => document.getElementById('wl-owner')?.click());
await page.waitForSelector('#scr-overview .niche-fam', { timeout: 25000 });
await page.waitForTimeout(700);
await page.evaluate(() => {
  window.__n = 0;
  window.__m = 0;
  document.addEventListener('click', (e) => { if (e.target.closest && e.target.closest('.nf-toggle')) window.__n++; }, true);
  document.getElementById('main').addEventListener('click', (e) => { if (e.target.closest && e.target.closest('.nf-toggle')) window.__m++; });
});
const fam = page.locator('#scr-overview .niche-fam');
await fam.scrollIntoViewIfNeeded();
await page.waitForTimeout(200);
await page.locator('#scr-overview .nf-toggle').click();
await page.waitForTimeout(350);
const out = await page.evaluate(() => {
  const box = document.querySelector('#scr-overview .niche-fam');
  const list = box.querySelector('.nf-list');
  return { docClicks: window.__n, mainClicks: window.__m, hidden: list.hidden, label: box.querySelector('.nf-t-txt').textContent, cls: box.className };
});
console.log(JSON.stringify(out));
await browser.close();
