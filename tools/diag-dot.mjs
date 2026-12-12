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
await page.evaluate(() => {
  window.__EVXL_DESKTOP__ = true;
  const p2 = (n) => String(n).padStart(2, '0');
  const d = new Date();
  const now = `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())} ${p2(d.getHours())}:${p2(d.getMinutes())}`;
  window.__now = now;
});
for (const [name, kovaak, newest] of [['fresh', true, 'now'], ['run', true, '2026-12-12 09:20'], ['off', false, '2026-12-12 09:20']]) {
  const st = await page.evaluate(({ kovaak, newest }) => {
    const T = window.__EVXL_TEST__;
    T.state.local = { ok: true, newest: newest === 'now' ? window.__now : newest, kovaak };
    T.paintRecLight();
    const el = document.getElementById('live');
    const dot = el.querySelector('i');
    return {
      cls: el.className, txt: el.innerText.replace(/\n/g, ' '),
      dot: getComputedStyle(dot).backgroundColor, shadow: getComputedStyle(dot).boxShadow.slice(0, 40),
      color: getComputedStyle(el).color
    };
  }, { kovaak, newest });
  console.log(name, JSON.stringify(st));
  const box = await page.locator('#side-acts').boundingBox();
  await page.screenshot({ path: `shots/n64-dot-${name}.png`, clip: { x: box.x, y: box.y, width: box.width, height: 90 } });
}
await browser.close();
