import { createRequire } from 'module';
const require = createRequire('F:/Manus/aim/evxl-dashboard-rust/package.json');
const { chromium } = require('playwright-core');
const browser = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--disable-gpu'] });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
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
  const T = window.__EVXL_TEST__;
  const d = new Date();
  const p2 = (n) => String(n).padStart(2, '0');
  const now = `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())} ${p2(d.getHours())}:${p2(d.getMinutes())}`;
  window.__now = now;
});
for (const w of [1440, 1200, 1000, 900, 820]) {
  await page.setViewportSize({ width: w, height: 900 });
  await page.waitForTimeout(350);
  const m = await page.evaluate(({ fresh }) => {
    const T = window.__EVXL_TEST__;
    T.state.local = { ok: true, newest: fresh ? window.__now : '2026-12-12 09:20', kovaak: true };
    T.paintRecLight();
    const el = document.getElementById('live');
    const t = el.querySelector('.live-t');
    return {
      vw: innerWidth,
      side: Math.round(document.getElementById('side-acts').getBoundingClientRect().width),
      liveW: Math.round(el.getBoundingClientRect().width),
      text: t.textContent,
      textW: Math.round(t.getBoundingClientRect().width),
      overflow: t.scrollWidth > el.clientWidth
    };
  }, { fresh: true });
  console.log(JSON.stringify(m));
}
await page.setViewportSize({ width: 1440, height: 900 });
await page.waitForTimeout(300);
const box = await page.locator('#side-acts').boundingBox();
await page.screenshot({ path: 'shots/n68-side.png', clip: { x: box.x, y: box.y, width: box.width, height: 110 } });
await page.setViewportSize({ width: 900, height: 900 });
await page.waitForTimeout(300);
await page.evaluate(() => { const T = window.__EVXL_TEST__; T.state.local = { ok: true, newest: '2026-12-12 09:20', kovaak: false }; T.paintRecLight(); });
const box2 = await page.locator('#side-acts').boundingBox();
await page.screenshot({ path: 'shots/n68-side-narrow.png', clip: { x: box2.x, y: box2.y, width: box2.width, height: 110 } });
await browser.close();
