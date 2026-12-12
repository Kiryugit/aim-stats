import { createRequire } from 'module';
const require = createRequire('F:/Manus/aim/evxl-dashboard-rust/package.json');
const { chromium } = require('playwright-core');
const browser = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--disable-gpu'] });
for (const [w, h, name] of [[1440, 1000, '1440'], [1024, 900, '1024'], [1600, 1000, '1600']]) {
  const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 2 });
  await page.goto('http://127.0.0.1:8098/', { waitUntil: 'load' });
  await page.waitForTimeout(700);
  await page.evaluate(() => new Promise((res) => {
    if (window.EVXL_SNAPSHOT) return res(1);
    const s = document.createElement('script'); s.src = 'data/snapshot.js'; s.onload = () => res(1); s.onerror = () => res(0); document.head.appendChild(s);
  }));
  await page.waitForTimeout(250);
  await page.evaluate(() => document.getElementById('wl-owner')?.click());
  await page.waitForSelector('#scr-overview .niche-fam', { timeout: 25000 });
  await page.locator('#scr-overview .niche-fam').scrollIntoViewIfNeeded();
  await page.waitForTimeout(450);
  await page.locator('#scr-overview .niche-fam').screenshot({ path: `shots/fam-after-${name}.png` });
  const info = await page.evaluate(() => {
    const box = document.querySelector('#scr-overview .niche-fam');
    const panel = document.querySelector('#scr-overview .niche-panel');
    const b = box.getBoundingClientRect();
    const p = panel.getBoundingClientRect();
    const title = box.querySelector('.nf-name')?.textContent;
    const kind = box.querySelector('.nf-kind')?.textContent;
    const labels = [...box.querySelectorAll('.nf-stats i')].map((x) => x.textContent);
    const stats = [...box.querySelectorAll('.nf-stats b')].map((x) => x.textContent);
    return { title, kind, labels, stats, box: { w: b.width, h: b.height }, panel: { w: p.width, h: p.height }, overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth };
  });
  console.log(name, JSON.stringify(info));
  await page.close();
}
await browser.close();
