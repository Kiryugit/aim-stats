/* 浮层验证：添加项目 / 自定义轮数 */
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
await page.waitForTimeout(700);
await page.evaluate(() => document.getElementById('tab-train')?.click());
await page.waitForSelector('#scr-train .dp-row', { timeout: 15000 }).catch(() => {});
await page.waitForTimeout(500);

/* 1. 添加项目浮层 */
const first = await page.$('#scr-train .dp-row');
const box = await first.boundingBox();
await page.mouse.click(box.x + 120, box.y + box.height / 2, { button: 'right' });
await page.waitForTimeout(250);
const addBtn = await page.evaluate(() => {
  const list = [...document.querySelectorAll('.ctx .ctx-i')];
  const b = list.find((x) => (x.textContent || '').indexOf('添加项目') >= 0);
  if (b) { b.click(); return true; }
  return false;
});
await page.waitForTimeout(400);
const picker = await page.evaluate(() => {
  const p = document.querySelector('.plan-pick');
  if (!p) return null;
  return { items: p.querySelectorAll('.pp-i').length, first: (p.querySelector('.pp-i .pp-nm') || {}).textContent };
});
console.log('PICKER:', JSON.stringify(picker));
await page.screenshot({ path: 'shots/plan-4-picker.png', fullPage: false });

/* 搜个词 */
await page.evaluate(() => {
  const i = document.querySelector('.plan-pick .pp-in');
  i.value = 'Voltaic';
  i.dispatchEvent(new Event('input', { bubbles: true }));
});
await page.waitForTimeout(250);
const searched = await page.evaluate(() => [...document.querySelectorAll('.plan-pick .pp-i .pp-nm')].slice(0, 4).map((x) => x.textContent));
console.log('SEARCH:', JSON.stringify(searched));

/* 加第一个 */
const before = await page.evaluate(() => document.querySelectorAll('#scr-train .dp-row').length);
await page.evaluate(() => { const b = document.querySelector('.plan-pick .pp-i:not([disabled])'); if (b) b.click(); });
await page.waitForTimeout(500);
const after = await page.evaluate(() => ({
  n: document.querySelectorAll('#scr-train .dp-row').length,
  names: [...document.querySelectorAll('#scr-train .dp-row .dp-nm')].map((x) => x.textContent)
}));
console.log('ADD:', before, '->', JSON.stringify(after));

/* 2. 自定义轮数浮层 */
await page.evaluate(() => {
  const row = document.querySelector('#scr-train .dp-row');
  const ev = new MouseEvent('contextmenu', { bubbles: true, clientX: 400, clientY: 300 });
  row.dispatchEvent(ev);
});
await page.waitForTimeout(250);
await page.evaluate(() => {
  const b = [...document.querySelectorAll('.ctx .ctx-i')].find((x) => (x.textContent || '').indexOf('自定义轮数') >= 0);
  if (b) b.click();
});
await page.waitForTimeout(350);
const numBox = await page.evaluate(() => {
  const p = document.querySelector('.plan-pick.is-narrow');
  return p ? { has: true, val: p.querySelector('.pp-num').value, tip: (p.querySelector('.pp-tip') || {}).textContent } : null;
});
console.log('NUMBOX:', JSON.stringify(numBox));
await page.screenshot({ path: 'shots/plan-5-num.png', fullPage: false });

/* 填 6 回车 */
await page.evaluate(() => {
  const i = document.querySelector('.plan-pick .pp-num');
  i.value = '6';
  i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
});
await page.waitForTimeout(500);
const rd = await page.evaluate(() => [...document.querySelectorAll('#scr-train .dp-row .dp-rounds')].map((x) => x.textContent.replace(/\s+/g, '')));
console.log('ROUNDS:', JSON.stringify(rd));

/* 3. 移除一个 */
await page.evaluate(() => {
  const row = document.querySelector('#scr-train .dp-row');
  row.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: 400, clientY: 300 }));
});
await page.waitForTimeout(250);
await page.evaluate(() => {
  const b = [...document.querySelectorAll('.ctx .ctx-i')].find((x) => (x.textContent || '').indexOf('从今日清单移除') >= 0);
  if (b) b.click();
});
await page.waitForTimeout(500);
console.log('AFTER REMOVE:', await page.evaluate(() => document.querySelectorAll('#scr-train .dp-row').length));

/* 4. 最终整体截图 */
await page.evaluate(() => document.querySelector('#scr-train .daily-plan')?.scrollIntoView({ block: 'center' }));
await page.waitForTimeout(400);
await page.screenshot({ path: 'shots/plan-6-end.png', fullPage: false });

await browser.close();
