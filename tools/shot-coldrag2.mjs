/* 列拖拽效果图：TOP 表与成绩明细页各拖一次，截局部 */
import { createRequire } from 'module';
const require = createRequire('F:/Manus/aim/evxl-dashboard-rust/package.json');
const { chromium } = require('playwright-core');

const browser = await chromium.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
  args: ['--disable-gpu']
});
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
page.on('pageerror', (e) => console.log('[pageerror]', e.message));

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
await page.waitForTimeout(600);

const dragTo = (scope, from, to) => page.evaluate(({ scope, from, to }) => {
  const ths = [...document.querySelectorAll(`${scope} thead th[data-key]`)];
  const src = ths.find((t) => t.dataset.key === from);
  const tgt = ths.find((t) => t.dataset.key === to);
  if (!src || !tgt) return 'missing';
  const dt = new DataTransfer();
  const fire = (el, type, x, y) => el.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: dt, clientX: x, clientY: y }));
  const sr = src.getBoundingClientRect();
  const tr = tgt.getBoundingClientRect();
  fire(src, 'dragstart', sr.left + 5, sr.top + 5);
  fire(tgt, 'dragover', tr.left + 3, tr.top + 6);
  fire(tgt, 'drop', tr.left + 3, tr.top + 6);
  fire(src, 'dragend', sr.left + 5, sr.top + 5);
  return 'ok';
}, { scope, from, to });

/* 1) TOP 表：分数拖到名次前 */
console.log('top drag:', await dragTo('#scr-overview .tbl.is-top', 'score', 'position'));
await page.waitForTimeout(600);
const topEl = await page.$('#scr-overview .panel:has(.tbl.is-top)');
await page.evaluate(() => document.querySelector('#scr-overview .tbl.is-top')?.closest('.panel')?.scrollIntoView({ block: 'center' }));
await page.waitForTimeout(500);
if (topEl) await topEl.screenshot({ path: 'shots/col-top-after.png' });

/* 2) 成绩明细页：积分拖到名次前 */
await page.evaluate(() => document.querySelector('[data-tab="results"]')?.click());
await page.waitForTimeout(1500);
console.log('res drag:', await dragTo('#scr-results .tbl', 'careerPoints', 'position'));
await page.waitForTimeout(600);
const resEl = await page.$('#scr-results .panel');
const resOrder = await page.evaluate(() => [...document.querySelectorAll('#scr-results .tbl thead th')].map((t) => t.dataset.key || '_pad'));
console.log('res order:', resOrder.join(' | '));
if (resEl) await resEl.screenshot({ path: 'shots/col-res-after.png' });

/* 3) 双击恢复两边 */
await page.evaluate(() => {
  const th = document.querySelector('#scr-results .tbl thead th[data-key="position"]');
  th?.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true }));
});
await page.waitForTimeout(500);
console.log('res reset:', (await page.evaluate(() => [...document.querySelectorAll('#scr-results .tbl thead th')].map((t) => t.dataset.key || '_pad'))).join(' | '));

await browser.close();
