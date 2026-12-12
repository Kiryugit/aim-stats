/* 真实鼠标拖拽复测：记录 dragstart/dragover/drop 是否触发，再按真机方式拖一次 */
import { createRequire } from 'module';
const require = createRequire('F:/Manus/aim/evxl-dashboard-rust/package.json');
const { chromium } = require('playwright-core');

const browser = await chromium.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
  args: ['--disable-gpu']
});
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
page.on('console', (m) => console.log('[page]', m.text()));
page.on('pageerror', (e) => console.log('[ERR]', e.message));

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
await page.waitForTimeout(800);

/* 侦听器：记录每个阶段是否到达 th */
await page.evaluate(() => {
  ['dragstart', 'dragenter', 'dragover', 'drop', 'dragend'].forEach((t) => {
    document.addEventListener(t, (e) => {
      const th = e.target.closest && e.target.closest('th');
      console.log(`EV ${t} target=${e.target.tagName} th=${th ? th.dataset.key : '-'} dt=${!!e.dataTransfer} types=${e.dataTransfer ? [...e.dataTransfer.types].join('/') : ''} defaultPrevented=${e.defaultPrevented}`);
    }, false);
  });
});

await page.evaluate(() => document.querySelector('#scr-overview .tbl.is-top').scrollIntoView({ block: 'center' }));
await page.waitForTimeout(600);
const src = await page.$('#scr-overview .tbl.is-top thead th[data-key="score"]');
const tgt = await page.$('#scr-overview .tbl.is-top thead th[data-key="topPercent"]');
const sb = await src.boundingBox();
const tb = await tgt.boundingBox();
console.log('src box', JSON.stringify(sb), 'tgt box', JSON.stringify(tb));

await page.mouse.move(sb.x + sb.width / 2, sb.y + sb.height / 2);
await page.mouse.down();
await page.waitForTimeout(120);
for (let i = 1; i <= 6; i++) {
  await page.mouse.move(sb.x + sb.width / 2 + i * 6, sb.y + sb.height / 2 + i * 2);
  await page.waitForTimeout(60);
}
await page.mouse.move(tb.x + 6, tb.y + tb.height / 2, { steps: 10 });
await page.waitForTimeout(200);
const mark = await page.evaluate(() => ({
  dragging: document.querySelectorAll('th.is-dragging').length,
  dropMark: document.querySelectorAll('th.is-drop-l, th.is-drop-r').length
}));
console.log('MARK', JSON.stringify(mark));
await page.mouse.up();
await page.waitForTimeout(600);
console.log('ORDER', (await page.evaluate(() => [...document.querySelectorAll('#scr-overview .tbl.is-top thead th')].map((t) => t.dataset.key || '_pad'))).join(' | '));
await browser.close();

