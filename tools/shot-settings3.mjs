import { createRequire } from 'module';
const require = createRequire('F:/Manus/aim/evxl-dashboard-rust/package.json');
const { chromium } = require('playwright-core');

const browser = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--disable-gpu'] });
const page = await browser.newPage({ viewport: { width: 1560, height: 980 }, deviceScaleFactor: 1 });
const errs = [];
page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
page.on('pageerror', (e) => errs.push('PAGEERROR ' + e.message));

await page.goto('http://127.0.0.1:8098/', { waitUntil: 'load' });
await page.waitForTimeout(700);
await page.evaluate(() => new Promise((res) => {
  if (window.EVXL_SNAPSHOT) return res(1);
  const s = document.createElement('script'); s.src = 'data/snapshot.js'; s.onload = () => res(1); document.body.appendChild(s);
}));
await page.waitForTimeout(250);
await page.evaluate(() => document.getElementById('wl-owner')?.click());
await page.waitForTimeout(1200);

await page.evaluate(() => {
  const b = document.getElementById('btn-settings');
  if (b) { b.scrollIntoView(); b.click(); }
});
await page.waitForTimeout(900);

const secs = ['acct', 'look', 'bg', 'data', 'more', 'export'];
for (const s of secs) {
  await page.evaluate((id) => {
    const b = document.querySelector(`#set-nav [data-goto="${id}"]`);
    if (b) b.click();
  }, s);
  await page.waitForTimeout(450);
  await page.screenshot({ path: `shots/set3-${s}.png` });
}

// 关窗询问（网页里没有托盘事件，直接亮出来看样式）
await page.evaluate(() => { document.getElementById('close-ask').hidden = false; });
await page.waitForTimeout(300);
await page.screenshot({ path: 'shots/set3-close.png' });

console.log('ERRORS:', errs.filter((e) => !/ERR_CONNECTION_CLOSED|favicon/.test(e)).join(' | ') || 'none');
await browser.close();
