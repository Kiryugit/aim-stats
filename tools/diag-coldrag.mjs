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
page.on('console', (m) => { if (m.type() === 'error') console.log('[console.error]', m.text().slice(0, 180)); });

await page.goto('http://127.0.0.1:8098/', { waitUntil: 'load' });
await page.waitForTimeout(2500);
await page.screenshot({ path: 'shots/col-diag-1.png' });

const info = await page.evaluate(() => ({
  tab: document.body.dataset.tab || (document.querySelector('[data-tab].is-active') || {}).dataset?.tab,
  scrOverview: !!document.getElementById('scr-overview'),
  scrLen: (document.getElementById('scr-overview') || {}).innerHTML?.length || 0,
  wlOwner: !!document.getElementById('wl-owner'),
  wlOwnerVisible: (() => { const e = document.getElementById('wl-owner'); if (!e) return null; const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; })(),
  snap: !!window.EVXL_SNAPSHOT,
  accts: (window.EVXL_SNAPSHOT || {}).accounts?.length,
  hasPlayer: !!window.EVXL_STATE,
  buttons: [...document.querySelectorAll('button[data-act],button[id]')].slice(0, 12).map((b) => b.id || b.dataset.act),
  bodyText: document.body.innerText.slice(0, 220).replace(/\n+/g, ' / ')
}));
console.log(JSON.stringify(info, null, 1));

/* 点 owner，等久一点 */
await page.evaluate(() => document.getElementById('wl-owner')?.click());
await page.waitForTimeout(6000);
await page.screenshot({ path: 'shots/col-diag-2.png' });
const after = await page.evaluate(() => ({
  scrLen: (document.getElementById('scr-overview') || {}).innerHTML?.length || 0,
  topTable: !!document.querySelector('#scr-overview table.tbl.is-top'),
  ths: [...document.querySelectorAll('#scr-overview th')].map((t) => t.dataset.key || '_pad'),
  bodyText: document.body.innerText.slice(0, 220).replace(/\n+/g, ' / ')
}));
console.log(JSON.stringify(after, null, 1));
await browser.close();
