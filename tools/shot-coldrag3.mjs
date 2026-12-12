/* v1.21.62：pointer 版列拖拽真机验证（真实鼠标，非合成 DragEvent） */
import { createRequire } from 'module';
const require = createRequire('F:/Manus/aim/evxl-dashboard-rust/package.json');
const { chromium } = require('playwright-core');

const browser = await chromium.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
  args: ['--disable-gpu']
});
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
page.on('pageerror', (e) => console.log('[ERR]', e.message));
await page.goto('http://127.0.0.1:8098/', { waitUntil: 'load' });
await page.waitForTimeout(1000);
await page.evaluate(() => new Promise((res) => {
  if (window.EVXL_SNAPSHOT) return res(1);
  const s = document.createElement('script');
  s.src = 'data/snapshot.js';
  s.onload = () => res(1);
  s.onerror = () => res(0);
  document.head.appendChild(s);
}));
await page.waitForTimeout(400);
await page.evaluate(() => document.getElementById('wl-owner')?.click());
await page.waitForSelector('#scr-overview table.tbl.is-top', { timeout: 25000 }).catch(() => {});
await page.waitForTimeout(800);

/* 先恢复默认列序 */
await page.evaluate(() => {
  const k = 'evxl.ui.v1';
  const o = JSON.parse(localStorage.getItem(k) || '{}');
  if (o.cols) delete o.cols.top;
  localStorage.setItem(k, JSON.stringify(o));
});
await page.reload({ waitUntil: 'load' });
await page.waitForTimeout(900);
await page.evaluate(() => new Promise((res) => {
  if (window.EVXL_SNAPSHOT) return res(1);
  const s = document.createElement('script');
  s.src = 'data/snapshot.js';
  s.onload = () => res(1);
  s.onerror = () => res(0);
  document.head.appendChild(s);
}));
await page.waitForTimeout(400);
await page.evaluate(() => document.getElementById('wl-owner')?.click());
await page.waitForSelector('#scr-overview table.tbl.is-top', { timeout: 25000 }).catch(() => {});
await page.waitForTimeout(800);

const order = () => page.evaluate(() =>
  [...document.querySelectorAll('th[data-tbl="top"][data-key]')].map((t) => `${t.dataset.key}:${(t.textContent || '').trim()}`).join(' | ')
);
console.log('BEFORE:', await order());

/* 表头在视口外时必须先滚进视野，否则鼠标事件会落到 <html> 上 */
await page.evaluate(() => document.querySelector('#scr-overview table.tbl.is-top')?.scrollIntoView({ block: 'center' }));
await page.waitForTimeout(500);

/* 拖「分数」到「名次」左边 */
const src = await page.$('th[data-tbl="top"][data-key="score"]');
const dst = await page.$('th[data-tbl="top"][data-key="position"]');
const a = await src.boundingBox();
const b = await dst.boundingBox();
console.log('srcBox', a && Math.round(a.x), 'dstBox', b && Math.round(b.x));
await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
await page.mouse.down();
await page.mouse.move(a.x + a.width / 2 - 20, a.y + a.height / 2, { steps: 4 });
await page.mouse.move(b.x + 12, b.y + b.height / 2, { steps: 14 });
await page.waitForTimeout(120);
const mid = await page.evaluate(() => ({
  dragging: !!document.querySelector('th.is-dragging'),
  marks: document.querySelectorAll('th.is-drop-l, th.is-drop-r').length,
  bodyCls: document.body.classList.contains('is-coldrag')
}));
console.log('MID:', JSON.stringify(mid));
await page.screenshot({ path: 'shots/col-drag2.png', fullPage: false });
await page.mouse.up();
await page.waitForTimeout(600);
console.log('AFTER:', await order());
const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('evxl.ui.v1') || '{}').__cols?.top);
console.log('SAVED:', JSON.stringify(saved));
await page.screenshot({ path: 'shots/col-drag2-after.png', fullPage: false });

/* 再验证：拖到表体行上也能落（不弹禁止符） */
const src2 = await page.$('th[data-tbl="top"][data-key="points"]');
const row = await page.$('#scr-overview table.tbl.is-top tbody tr:nth-child(3) td:nth-child(2)');
if (src2 && row) {
  const c = await src2.boundingBox();
  const d = await row.boundingBox();
  await page.mouse.move(c.x + c.width / 2, c.y + c.height / 2);
  await page.mouse.down();
  await page.mouse.move(c.x + c.width / 2, c.y + 22, { steps: 4 });
  await page.mouse.move(d.x + d.width - 6, d.y + d.height / 2, { steps: 12 });
  await page.waitForTimeout(120);
  await page.mouse.up();
  await page.waitForTimeout(500);
  console.log('AFTER-ROW:', await order());
}

await browser.close();
