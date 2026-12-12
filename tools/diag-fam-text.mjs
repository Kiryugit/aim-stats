import { createRequire } from 'module';
const require = createRequire('F:/Manus/aim/evxl-dashboard-rust/package.json');
const { chromium } = require('playwright-core');
const browser = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--disable-gpu'] });
for (const w of [1440, 1280, 1024]) {
  const page = await browser.newPage({ viewport: { width: w, height: 1000 }, deviceScaleFactor: 2 });
  await page.goto('http://127.0.0.1:8098/', { waitUntil: 'load' });
  await page.waitForTimeout(600);
  await page.evaluate(() => new Promise((res) => {
    if (window.EVXL_SNAPSHOT) return res(1);
    const s = document.createElement('script'); s.src = 'data/snapshot.js'; s.onload = () => res(1); s.onerror = () => res(0); document.head.appendChild(s);
  }));
  await page.waitForTimeout(200);
  await page.evaluate(() => document.getElementById('wl-owner')?.click());
  await page.waitForSelector('#scr-overview .niche-fam', { timeout: 25000 });
  await page.locator('#scr-overview .niche-fam').scrollIntoViewIfNeeded();
  await page.waitForTimeout(300);
  const info = await page.evaluate(() => {
    const box = document.querySelector('#scr-overview .niche-fam');
    const why = box.querySelector('.nf-why');
    const cs = getComputedStyle(why);
    return {
      width: box.getBoundingClientRect().width,
      whyHeight: why.getBoundingClientRect().height,
      lineHeight: cs.lineHeight,
      fontSize: cs.fontSize,
      whyScrollWidth: why.scrollWidth,
      whyClientWidth: why.clientWidth,
      text: why.textContent
    };
  });
  console.log(w, JSON.stringify(info));
  await page.close();
}
await browser.close();
