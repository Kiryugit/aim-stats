import { createRequire } from 'module';
const require = createRequire('F:/Manus/aim/evxl-dashboard-rust/package.json');
const { chromium } = require('playwright-core');

const browser = await chromium.connectOverCDP('http://127.0.0.1:9229');
const ctx = browser.contexts()[0];
const page = ctx.pages()[0];
await page.waitForTimeout(600);
await page.evaluate(() => { try { window.__EVXL_TEST__ && window.__EVXL_TEST__.setBgMode(false); } catch (e) {} });
await page.waitForTimeout(400);

const opened = await page.evaluate(() => {
  const b = document.getElementById('btn-settings');
  if (!b) return 'no-btn';
  b.scrollIntoView(); b.click();
  return 'ok';
});
await page.waitForTimeout(900);
await page.evaluate(() => {
  const b = document.querySelector('#set-nav [data-goto="bg"]');
  if (b) b.click();
});
await page.waitForTimeout(500);
const info = await page.evaluate(() => {
  const bg = document.getElementById('set-bg');
  const now = document.getElementById('bg-now');
  const n = document.getElementById('set-bg-n');
  const note = document.getElementById('close-note');
  return {
    isWeb: bg && bg.classList.contains('is-web'),
    meta: n && n.textContent,
    nowHidden: now ? now.hidden : null,
    note: note && note.textContent.slice(0, 30),
    closeMode: (window.__EVXL_TEST__ && window.__EVXL_TEST__.closeMode && window.__EVXL_TEST__.closeMode()) || null
  };
});
console.log('OPEN', opened, JSON.stringify(info));
await page.screenshot({ path: 'shots/app-settings-bg.png' });
await browser.close().catch(() => {});
