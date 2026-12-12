import { createRequire } from 'module';
const require = createRequire('F:/Manus/aim/evxl-dashboard-rust/package.json');
const { chromium } = require('playwright-core');

const browser = await chromium.connectOverCDP('http://127.0.0.1:9229');
const ctx = browser.contexts()[0];
const page = ctx.pages()[0];
console.log('URL', page.url());
await page.waitForTimeout(1500);

// 1) 触发一次「关闭」，看是否弹出自己的对话框而不是直接退出
const r1 = await page.evaluate(async () => {
  const core = window.__TAURI__ && window.__TAURI__.core;
  if (!core) return 'no-tauri';
  await core.invoke('win_close').catch((e) => String(e));
  return 'invoked';
});
await page.waitForTimeout(900);
const state1 = await page.evaluate(() => {
  const s = document.getElementById('close-ask');
  return { shown: s ? !s.hidden : null };
});
console.log('CLOSE', r1, JSON.stringify(state1));

await page.screenshot({ path: 'shots/app-close-ask.png' });

// 2) 选「收进托盘」→ 窗口应隐藏，进程仍在
const clicked = await page.evaluate(() => {
  const b = document.querySelector('#close-ask [data-close="tray"]');
  if (!b) return 'no-btn';
  b.click();
  return 'ok';
});
await page.waitForTimeout(1200);
console.log('CLICK', clicked);

await browser.close().catch(() => {});
