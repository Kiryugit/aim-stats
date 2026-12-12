/* 列拖拽真机验证：默认顺序 → 拖 score 到 position 前 → 刷新看持久化 → 双击恢复 */
import { createRequire } from 'module';
const require = createRequire('F:/Manus/aim/evxl-dashboard-rust/package.json');
const { chromium } = require('playwright-core');

const URL = 'http://127.0.0.1:8098/';
const browser = await chromium.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
  args: ['--disable-gpu']
});
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
const errs = [];
page.on('pageerror', (e) => errs.push(e.message));

await page.goto(URL, { waitUntil: 'load' });
await page.waitForTimeout(1800);

const owner = await page.$('#wl-owner');
console.log('wl-owner found:', !!owner);
if (owner) await owner.click();
await page.waitForTimeout(6500);

let tbl = await page.$('#scr-overview table.tbl.is-top');
if (!tbl) {
  const tab = await page.$('[data-tab="overview"]');
  if (tab) await tab.click();
  await page.waitForTimeout(1500);
  tbl = await page.$('#scr-overview table.tbl.is-top');
}
console.log('top table:', !!tbl);

const readOrder = () => page.evaluate(() =>
  [...document.querySelectorAll('#scr-overview .tbl.is-top thead th')].map((t) => t.dataset.key || '_pad')
);
const readRow = () => page.evaluate(() => {
  const tr = document.querySelector('#scr-overview .tbl.is-top tbody tr');
  if (!tr) return [];
  return [...tr.children].map((td) => (td.querySelector('[data-copy]') ? 'NAME:' + td.querySelector('[data-copy]').textContent : td.textContent.trim().slice(0, 14)));
});

console.log('order0:', (await readOrder()).join(' | '));
console.log('row0  :', (await readRow()).join(' | '));
await page.screenshot({ path: 'shots/col-default.png' });

/* 拖「分数」到「名次」左半边 */
const dragged = await page.evaluate(() => {
  const ths = [...document.querySelectorAll('#scr-overview .tbl.is-top thead th[data-key]')];
  const src = ths.find((t) => t.dataset.key === 'score');
  const tgt = ths.find((t) => t.dataset.key === 'position');
  if (!src || !tgt) return 'missing';
  const dt = new DataTransfer();
  const fire = (el, type, x, y) => el.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: dt, clientX: x, clientY: y }));
  const sr = src.getBoundingClientRect();
  fire(src, 'dragstart', sr.left + 5, sr.top + 5);
  const tr = tgt.getBoundingClientRect();
  fire(tgt, 'dragover', tr.left + 3, tr.top + 5);
  fire(tgt, 'drop', tr.left + 3, tr.top + 5);
  fire(src, 'dragend', sr.left + 5, sr.top + 5);
  return 'done';
});
console.log('drag:', dragged);
await page.waitForTimeout(700);
console.log('order1:', (await readOrder()).join(' | '));
console.log('row1  :', (await readRow()).join(' | '));
await page.screenshot({ path: 'shots/col-drag.png' });

/* 刷新看是否记住 */
await page.reload({ waitUntil: 'load' });
await page.waitForTimeout(4000);
let tab2 = await page.$('#scr-overview table.tbl.is-top');
if (!tab2) {
  const owner2 = await page.$('#wl-owner');
  if (owner2) await owner2.click();
  await page.waitForTimeout(6500);
}
console.log('order-reload:', (await readOrder()).join(' | '));

/* 双击恢复默认 */
await page.evaluate(() => {
  const th = document.querySelector('#scr-overview .tbl.is-top thead th[data-key="score"]');
  if (th) th.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true }));
});
await page.waitForTimeout(600);
console.log('order-reset:', (await readOrder()).join(' | '));

/* 成绩明细页也看一眼 */
const resTab = await page.$('[data-tab="results"]');
if (resTab) {
  await resTab.click();
  await page.waitForTimeout(1200);
  const rOrder = await page.evaluate(() => [...document.querySelectorAll('#scr-results .tbl thead th')].map((t) => t.dataset.key || '_pad'));
  console.log('results-order:', rOrder.join(' | '));
  await page.screenshot({ path: 'shots/col-results.png' });
}

console.log('pageerrors:', errs.length ? errs.join(' ;; ') : 'none');
await browser.close();

