import { createRequire } from 'module';
const require = createRequire('F:/Manus/aim/evxl-dashboard-rust/package.json');
const { chromium } = require('playwright-core');

const browser = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--disable-gpu'] });
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
const errs = [];
page.on('pageerror', (e) => errs.push('PAGEERROR: ' + e.message));
page.on('console', (m) => { if (m.type() === 'error') errs.push('CONSOLE: ' + m.text()); });

await page.goto('http://127.0.0.1:8098/', { waitUntil: 'load' });
await page.waitForTimeout(900);
await page.evaluate(() => new Promise((res) => {
  if (window.EVXL_SNAPSHOT) return res(1);
  const s = document.createElement('script'); s.src = 'data/snapshot.js'; s.onload = () => res(1); document.body.appendChild(s);
}));
await page.waitForTimeout(350);
await page.evaluate(() => document.getElementById('wl-owner')?.click());
await page.waitForSelector('#scr-overview .rx', { timeout: 25000 });
await page.waitForTimeout(900);

await page.evaluate(() => { window.__EVXL_DESKTOP__ = true; });
const side = page.locator('#side-acts');
await side.scrollIntoViewIfNeeded();
const b = await side.boundingBox();
await page.screenshot({ path: 'shots/v171-side.png', clip: { x: b.x - 8, y: b.y - 10, width: b.width + 20, height: b.height + 70 } });
console.log('LAUNCH TEXT:', (await page.locator('#btn-launch').innerText()).trim(), '| class=', await page.locator('#btn-launch').getAttribute('class'));

// 未运行态
await page.evaluate(() => {
  const T = window.__EVXL_TEST__;
  T.state.local = { ok: true, newest: '2026-12-12 09:20', kovaak: false };
  T.paintRecLight();
});
await page.waitForTimeout(200);
console.log('IDLE class=', await page.locator('#btn-launch').getAttribute('class'));
const b2 = await side.boundingBox();
await page.screenshot({ path: 'shots/v171-side-idle.png', clip: { x: b2.x - 8, y: b2.y - 10, width: b2.width + 20, height: b2.height + 70 } });

// 运行态
await page.evaluate(() => {
  const T = window.__EVXL_TEST__;
  T.state.local = { ok: true, newest: '2026-12-12 09:20', kovaak: true };
  T.paintRecLight();
});
await page.waitForTimeout(200);
console.log('RUN class=', await page.locator('#btn-launch').getAttribute('class'));

// hover 同步
await page.locator('#btn-refresh').hover();
await page.waitForTimeout(260);
const b3 = await side.boundingBox();
await page.screenshot({ path: 'shots/v171-side-hover.png', clip: { x: b3.x - 8, y: b3.y - 10, width: b3.width + 20, height: b3.height + 70 } });

// 总览训练卡 hover
const rx = page.locator('#scr-overview .rx-row').first();
await rx.scrollIntoViewIfNeeded();
await page.waitForTimeout(200);
const rb = await rx.boundingBox();
await page.screenshot({ path: 'shots/v171-rx-normal.png', clip: { x: rb.x - 6, y: rb.y - 6, width: rb.width + 12, height: rb.height + 12 } });
await rx.hover();
await page.waitForTimeout(260);
await page.screenshot({ path: 'shots/v171-rx-hover.png', clip: { x: rb.x - 6, y: rb.y - 6, width: rb.width + 12, height: rb.height + 12 } });

await page.mouse.move(10, 10);
await page.waitForTimeout(200);
await page.screenshot({ path: 'shots/v171-full.png', fullPage: false });
console.log('ERRORS:', errs.length ? errs.join(' || ') : 'none');
await browser.close();
