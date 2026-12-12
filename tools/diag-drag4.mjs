/* 复测 1：拖到表头上；复测 2：拖到表体行上（用户真实手滑路径） */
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
let blocked = 0;
page.on('console', (m) => { if (/dragover/.test(m.text()) && /defaultPrevented=false/.test(m.text())) blocked++; });

await page.goto('http://127.0.0.1:8098/', { waitUntil: 'load' });
await page.waitForTimeout(1200);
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
await page.evaluate(() => document.querySelector('#scr-overview .tbl.is-top').scrollIntoView({ block: 'center' }));
await page.waitForTimeout(700);

const order = () => page.evaluate(() => [...document.querySelectorAll('#scr-overview .tbl.is-top thead th')].map((t) => t.dataset.key || '_pad').join(' | '));

async function drag(fromKey, targetSel, dx = 0, dy = 0) {
  const src = await page.$(`#scr-overview .tbl.is-top thead th[data-key="${fromKey}"]`);
  const tgt = await page.$(targetSel);
  const sb = await src.boundingBox();
  const tb = await tgt.boundingBox();
  await page.mouse.move(sb.x + sb.width / 2, sb.y + sb.height / 2);
  await page.mouse.down();
  for (let i = 1; i <= 5; i++) {
    await page.mouse.move(sb.x + sb.width / 2 - i * 8, sb.y + sb.height / 2 + i * 3);
    await page.waitForTimeout(50);
  }
  await page.mouse.move(tb.x + dx, tb.y + dy, { steps: 12 });
  await page.waitForTimeout(220);
  const mark = await page.evaluate(() => document.querySelectorAll('th.is-drop-l, th.is-drop-r').length);
  await page.mouse.up();
  await page.waitForTimeout(600);
  return mark;
}

console.log('before :', await order());
let m1 = await drag('score', '#scr-overview .tbl.is-top thead th[data-key="position"]', 4, 10);
console.log('drop-on-thead mark:', m1, '→', await order());

/* 复位 */
await page.evaluate(() => {
  document.querySelector('#scr-overview .tbl.is-top thead th[data-key="score"]')?.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true }));
});
await page.waitForTimeout(600);

/* 关键用例：从「分数」拖到表体第 3 行的「名次」单元格上（手滑到表体） */
const row3Th = '#scr-overview .tbl.is-top tbody tr:nth-child(3) td:nth-child(3)';
let m2 = await drag('score', row3Th, 10, 8);
console.log('drop-on-body mark:', m2, '→', await order());
console.log('blocked dragover count:', blocked);
await browser.close();
