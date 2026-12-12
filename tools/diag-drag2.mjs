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
page.on('console', (m) => console.log('[c]', m.type(), m.text().slice(0, 220)));

await page.goto('http://127.0.0.1:8098/', { waitUntil: 'load' });
await page.waitForTimeout(1200);
/* 无代理环境下 API 拿不到数据：主动把本地快照挂上，addAndOpen 会走快照 */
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
await page.waitForSelector('#scr-overview table.tbl.is-top', { timeout: 25000 }).catch(() => console.log('WAIT: top table timeout'));
await page.waitForTimeout(800);

const probe = await page.evaluate(() => {
  const ths = [...document.querySelectorAll('#scr-overview .tbl.is-top thead th[data-key]')];
  return ths.map((t) => ({
    key: t.dataset.key,
    drag: t.dataset.drag,
    draggable: t.getAttribute('draggable'),
    cls: t.className
  }));
});
console.log('TH PROBE:', JSON.stringify(probe));

const run = await page.evaluate(() => {
  const ths = [...document.querySelectorAll('#scr-overview .tbl.is-top thead th[data-key]')];
  const src = ths.find((t) => t.dataset.key === 'score');
  const tgt = ths.find((t) => t.dataset.key === 'position');
  const dt = new DataTransfer();
  const fire = (el, type, x, y) => el.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: dt, clientX: x, clientY: y }));
  const sr = src.getBoundingClientRect();
  const tr = tgt.getBoundingClientRect();
  const before = localStorage.getItem('evxl.ui.v1');
  fire(src, 'dragstart', sr.left + 5, sr.top + 5);
  const marked = document.querySelectorAll('th.is-dragging').length;
  fire(tgt, 'dragover', tr.left + 3, tr.top + 5);
  const dropMark = document.querySelectorAll('th.is-drop-l, th.is-drop-r').length;
  fire(tgt, 'drop', tr.left + 3, tr.top + 5);
  const after = localStorage.getItem('evxl.ui.v1');
  fire(src, 'dragend', sr.left + 5, sr.top + 5);
  return { marked, dropMark, beforeHasCols: /__cols/.test(before || ''), afterHasCols: /__cols/.test(after || ''), afterCols: (JSON.parse(after || '{}') || {}).__cols };
});
console.log('RUN:', JSON.stringify(run));
await page.waitForTimeout(800);
console.log('ORDER:', (await page.evaluate(() => [...document.querySelectorAll('#scr-overview .tbl.is-top thead th')].map((t) => t.dataset.key || '_pad'))).join(' | '));
await browser.close();
