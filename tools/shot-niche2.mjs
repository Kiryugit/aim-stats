/* NICHE 重建验证：三个模式各截一张面板图，并量高度 */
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
await page.waitForTimeout(1100);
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
await page.waitForSelector('#scr-overview .niche-panel', { timeout: 25000 }).catch(() => {});
await page.waitForTimeout(700);

/* 清掉上一轮可能存下的模式，从 A 开始 */
await page.evaluate(() => {
  try {
    const k = 'evxl.ui.v1';
    const o = JSON.parse(localStorage.getItem(k) || '{}');
    o.niche = Object.assign({}, o.niche, { mode: 'a' });
    localStorage.setItem(k, JSON.stringify(o));
  } catch (e) {}
});

for (const m of ['a', 'b', 'c']) {
  const btn = await page.$(`[data-act="niche-mode"][data-mode="${m}"]`);
  if (btn) await btn.click();
  await page.waitForTimeout(600);
  const el = await page.$('#scr-overview .niche-panel');
  const box = el ? await el.boundingBox() : null;
  const info = await page.evaluate(() => {
    const p = document.querySelector('#scr-overview .niche-panel');
    if (!p) return null;
    const rows = [...p.querySelectorAll('.niche-row')].map((r) => {
      const bar = r.querySelector('.nb > i');
      return {
        k: r.querySelector('.nk')?.textContent,
        v: r.querySelector('.nv b')?.textContent,
        barW: bar ? bar.style.width : null,
        s: r.querySelector('.ns b')?.textContent
      };
    });
    const viz = p.querySelector('.niche-viz');
    return { h: Math.round(p.getBoundingClientRect().height), mode: p.dataset.mode, vizH: viz ? Math.round(viz.getBoundingClientRect().height) : 0, rows };
  });
  console.log(`MODE ${m}:`, JSON.stringify(info));
  await page.evaluate(() => document.querySelector('#scr-overview .niche-panel')?.scrollIntoView({ block: 'center' }));
  await page.waitForTimeout(300);
  await page.screenshot({ path: `shots/niche2-${m}.png`, fullPage: false });
}

await browser.close();

