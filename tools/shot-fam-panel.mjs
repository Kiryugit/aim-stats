import { createRequire } from 'module';
const require = createRequire('F:/Manus/aim/evxl-dashboard-rust/package.json');
const { chromium } = require('playwright-core');
const browser = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--disable-gpu'] });
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: 2 });
await page.goto('http://127.0.0.1:8098/', { waitUntil: 'load' });
await page.waitForTimeout(700);
await page.evaluate(() => new Promise((res) => {
  if (window.EVXL_SNAPSHOT) return res(1);
  const s = document.createElement('script'); s.src = 'data/snapshot.js'; s.onload = () => res(1); s.onerror = () => res(0); document.head.appendChild(s);
}));
await page.waitForTimeout(250);
await page.evaluate(() => document.getElementById('wl-owner')?.click());
await page.waitForSelector('#scr-overview .niche-panel', { timeout: 25000 });
await page.locator('#scr-overview .niche-panel').scrollIntoViewIfNeeded();
await page.waitForTimeout(450);
await page.locator('#scr-overview .niche-panel').screenshot({ path: 'shots/fam-panel-1600.png' });
await page.locator('#scr-overview .nf-toggle').click();
await page.waitForTimeout(250);
await page.locator('#scr-overview .niche-panel').screenshot({ path: 'shots/fam-panel-open-1600.png' });
console.log(await page.evaluate(() => {
  const box = document.querySelector('#scr-overview .niche-fam');
  const why = box.querySelector('.nf-why');
  return {
    whyLines: Math.round(why.getBoundingClientRect().height / parseFloat(getComputedStyle(why).lineHeight)),
    whyHeight: why.getBoundingClientRect().height,
    whyLineHeight: getComputedStyle(why).lineHeight,
    toggle: box.querySelector('.nf-toggle')?.textContent.trim(),
    listHidden: box.querySelector('.nf-list')?.hidden,
    listCount: box.querySelectorAll('.nf-i').length,
    panelOverflowX: box.scrollWidth - box.clientWidth
  };
}));
await browser.close();
