/* 诊断 pointer 事件是否到达表头 */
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
page.on('console', (m) => { if (m.type() === 'error') console.log('[CONSOLE]', m.text()); });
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

const html = await page.evaluate(() => {
  const t = document.querySelector('th[data-tbl="top"][data-key="score"]');
  return { has: !!t, drag: t && t.getAttribute('data-drag'), cls: t && t.className, outer: t && t.outerHTML.slice(0, 220) };
});
console.log('TH:', JSON.stringify(html));

await page.evaluate(() => {
  window.__ev = { pd: 0, pm: 0, pu: 0, target: '' };
  document.addEventListener('pointerdown', (e) => { window.__ev.pd++; window.__ev.target = (e.target && e.target.tagName) + '.' + (e.target && e.target.className); }, true);
  document.addEventListener('pointermove', () => { window.__ev.pm++; }, true);
  document.addEventListener('pointerup', () => { window.__ev.pu++; }, true);
});

const src = await page.$('th[data-tbl="top"][data-key="score"]');
const a = await src.boundingBox();
console.log('box', JSON.stringify(a));
await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
await page.mouse.down();
await page.mouse.move(a.x + a.width / 2 - 30, a.y + a.height / 2, { steps: 5 });
await page.waitForTimeout(200);
const ev = await page.evaluate(() => ({
  ...window.__ev,
  dragging: !!document.querySelector('th.is-dragging'),
  bodyCls: document.body.classList.contains('is-coldrag'),
  marks: document.querySelectorAll('th.is-drop-l, th.is-drop-r').length
}));
console.log('EV:', JSON.stringify(ev));
await page.mouse.up();

await browser.close();
