import { createRequire } from 'module';
const require = createRequire('F:/Manus/aim/evxl-dashboard-rust/package.json');
const { chromium } = require('playwright-core');

const browser = await chromium.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true, args: ['--disable-gpu', '--force-device-scale-factor=1']
});
const page = await browser.newPage({ viewport: { width: 1440, height: 1080 } });
const errs = [];
page.on('pageerror', (e) => errs.push('PAGEERROR: ' + e.message));
page.on('console', (m) => { if (m.type() === 'error') errs.push('CONSOLE: ' + m.text()); });

await page.goto('http://127.0.0.1:8098/', { waitUntil: 'load' });
await page.waitForTimeout(900);
await page.evaluate(() => new Promise((res) => {
  if (window.EVXL_SNAPSHOT) return res(1);
  const s = document.createElement('script'); s.src = 'data/snapshot.js';
  s.onload = () => res(1); s.onerror = () => res(0); document.head.appendChild(s);
}));
await page.waitForTimeout(350);
await page.evaluate(() => document.getElementById('wl-owner')?.click());
await page.waitForSelector('#scr-overview .niche-panel', { timeout: 25000 });
await page.waitForTimeout(900);

const fam = page.locator('#scr-overview .niche-fam');
await fam.scrollIntoViewIfNeeded();
await page.waitForTimeout(200);
console.log('FAM HEAD:', (await fam.locator('.nf-head').innerText()).replace(/\n/g, ' | '));
console.log('FAM STATS:', (await fam.locator('.nf-stats').innerText()).replace(/\n/g, ' / '));
console.log('FAM BEST:', await fam.locator('.nf-bestline').innerText());
console.log('TOGGLE:', await fam.locator('.nf-toggle').innerText());
await page.screenshot({ path: 'shots/niche4-fam.png', clip: await fam.boundingBox() });

// 展开
await fam.locator('.nf-toggle').click();
await page.waitForTimeout(250);
const n = await fam.locator('.nf-i').count();
console.log('MEMBERS:', n);
console.log('MEMBER1:', (await fam.locator('.nf-i').first().innerText()).replace(/\n/g, ' | '));
console.log('TOGGLE AFTER:', (await fam.locator('.nf-toggle').innerText()).trim());
const fullBox = await page.locator('#scr-overview .niche-panel').boundingBox();
await page.screenshot({ path: 'shots/niche4-open.png', clip: fullBox });

// 收起点 chip
await fam.locator('.nf-toggle').click();
await page.waitForTimeout(150);
console.log('COLLAPSED:', await fam.locator('.nf-list').isHidden());

// 点第一颗 chip 出菜单
const chip = page.locator('#scr-overview .tier-chip').first();
await chip.scrollIntoViewIfNeeded();
const cname = await chip.getAttribute('data-scene');
await chip.click();
await page.waitForTimeout(250);
const ctx = page.locator('.ctx');
console.log('CHIP:', cname);
console.log('CTX ITEMS:', (await ctx.locator('.ctx-i').allInnerTexts()).join(' / '));
await page.screenshot({ path: 'shots/niche4-ctx.png' });

// 点「在训练页查看」
const items = ctx.locator('.ctx-i');
const labels = await items.allInnerTexts();
const idx = labels.findIndex((t) => t.indexOf('训练页') >= 0);
await items.nth(idx).click();
await page.waitForTimeout(700);
const trainQ = await page.evaluate(() => {
  const i = document.querySelector('#scr-train input[type="search"], #scr-train .train-q input');
  return i ? i.value : null;
});
const tabNow = await page.evaluate(() => window.__EVXL_TEST__.state.tab);
console.log('TRAIN TAB:', tabNow, 'Q:', trainQ);
await page.screenshot({ path: 'shots/niche4-train.png' });

console.log('ERRORS:', errs.length ? errs.join(' || ') : 'none');
await browser.close();
