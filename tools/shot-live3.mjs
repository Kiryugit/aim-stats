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
await page.waitForTimeout(900);
await page.evaluate(() => { window.__EVXL_DESKTOP__ = true; });
const states = [
  ['off', false, '2026-12-12 09:20'],
  ['run', true, '2026-12-12 09:20'],
  ['fresh', true, 'NOW']
];
for (const [name, kov, newest] of states) {
  await page.evaluate(({ kov, newest }) => {
    const T = window.__EVXL_TEST__;
    const d = new Date();
    const p2 = (n) => String(n).padStart(2, '0');
    const now = `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())} ${p2(d.getHours())}:${p2(d.getMinutes())}`;
    T.state.local = { ok: true, newest: newest === 'NOW' ? now : newest, kovaak: kov };
    T.paintRecLight();
  }, { kov, newest });
  await page.waitForTimeout(180);
  const box = await page.locator('#side-acts').boundingBox();
  await page.screenshot({ path: `shots/n69-${name}.png`, clip: { x: box.x, y: box.y + box.height - 150, width: box.width + 6, height: 150 } });
  console.log(name, (await page.locator('#live').innerText()).replace(/\n/g, ' '), await page.locator('#live').getAttribute('class'));
}
await browser.close();
