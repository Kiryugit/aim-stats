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
await page.waitForSelector('#scr-overview .niche-fam', { timeout: 25000 });
await page.waitForTimeout(900);

/* ---------- 1. 家族块：收起态 ---------- */
const fam = page.locator('#scr-overview .niche-fam');
await fam.scrollIntoViewIfNeeded();
await page.waitForTimeout(200);
console.log('FAM HEAD:', (await fam.locator('.nf-head').innerText()).replace(/\n/g, ' | '));
console.log('FAM STATS:', (await fam.locator('.nf-stats').innerText()).replace(/\n/g, ' / '));
console.log('FAM BEST:', (await fam.locator('.nf-bestline').innerText()).replace(/\n/g, ' '));
console.log('TOGGLE:', (await fam.locator('.nf-toggle').innerText()).replace(/\n/g, ' '));
await page.locator('#scr-overview .niche-panel').scrollIntoViewIfNeeded();
await page.waitForTimeout(150);
const panelBox = await page.locator('#scr-overview .niche-panel').boundingBox();
await page.screenshot({ path: 'shots/n64-niche.png', clip: panelBox });

/* ---------- 2. 展开 ---------- */
await fam.locator('.nf-toggle').click();
await page.waitForTimeout(280);
console.log('OPEN:', !(await fam.locator('.nf-list').isHidden()), 'N=', await fam.locator('.nf-i').count());
console.log('TOGGLE OPEN:', (await fam.locator('.nf-toggle').innerText()).replace(/\n/g, ' '));
await page.screenshot({ path: 'shots/n64-niche-open.png', clip: await page.locator('#scr-overview .niche-panel').boundingBox() });

/* ---------- 3. chip -> 菜单 -> 训练页 ---------- */
await fam.locator('.nf-toggle').click();
await page.waitForTimeout(150);
const chip = page.locator('#scr-overview .tier-chip').nth(1);
await chip.scrollIntoViewIfNeeded();
const cname = await chip.getAttribute('data-scene');
await chip.click();
await page.waitForTimeout(250);
const ctx = page.locator('.ctx');
console.log('CHIP:', cname, '| CTX:', (await ctx.locator('.ctx-i').allInnerTexts()).join(' / ').replace(/\n/g, ' '));
await page.screenshot({ path: 'shots/n64-ctx.png' });
await page.keyboard.press('Escape');
await page.waitForTimeout(150);

/* ---------- 4. 训练页跳转 ---------- */
await page.evaluate((n) => window.__EVXL_TEST__.gotoTrainScene(n), cname);
await page.waitForTimeout(700);
const after = await page.evaluate(() => ({
  tab: window.__EVXL_TEST__.state.tab,
  q: window.__EVXL_TEST__.state.ui.train.q,
  view: window.__EVXL_TEST__.state.ui.train.view
}));
console.log('TRAIN:', JSON.stringify(after));
await page.screenshot({ path: 'shots/n64-train.png' });

/* ---------- 5. 采集灯三态 ---------- */
await page.evaluate(() => {
  window.__EVXL_DESKTOP__ = true;
  const T = window.__EVXL_TEST__;
  const today = new Date();
  const p2 = (n) => String(n).padStart(2, '0');
  const now = `${today.getFullYear()}-${p2(today.getMonth() + 1)}-${p2(today.getDate())} ${p2(today.getHours())}:${p2(today.getMinutes())}`;
  T.state.local = { ok: true, dir: 'x', total: 10, scanned: 10, scenes: 5, hit: 5, changed: 0, newest: now, kovaak: true, at: '' };
  T.paintRecLight();
});
await page.waitForTimeout(200);
const liveBox = await page.locator('#side-acts').boundingBox();
await page.screenshot({ path: 'shots/n64-live-live.png', clip: liveBox });
console.log('LIVE 1:', (await page.locator('#live').innerText()).replace(/\n/g, ' '), '| class=', await page.locator('#live').getAttribute('class'));

await page.evaluate(() => {
  const T = window.__EVXL_TEST__;
  const today = new Date();
  const p2 = (n) => String(n).padStart(2, '0');
  const old = `${today.getFullYear()}-${p2(today.getMonth() + 1)}-${p2(today.getDate())} 09:20`;
  T.state.local = { ok: true, dir: 'x', total: 10, scanned: 10, scenes: 5, hit: 5, changed: 0, newest: old, kovaak: true, at: '' };
  T.paintRecLight();
});
await page.waitForTimeout(200);
console.log('LIVE 2:', (await page.locator('#live').innerText()).replace(/\n/g, ' '), '| class=', await page.locator('#live').getAttribute('class'));
await page.screenshot({ path: 'shots/n64-live-run.png', clip: liveBox });

await page.evaluate(() => {
  const T = window.__EVXL_TEST__;
  T.state.local = { ok: true, dir: 'x', total: 10, scanned: 10, scenes: 5, hit: 5, changed: 0, newest: '2026-12-12 09:20', kovaak: false, at: '' };
  T.paintRecLight();
});
await page.waitForTimeout(200);
console.log('LIVE 3:', (await page.locator('#live').innerText()).replace(/\n/g, ' '), '| class=', await page.locator('#live').getAttribute('class'));
await page.screenshot({ path: 'shots/n64-live-off.png', clip: liveBox });

/* 网页版（非桌面）应整行隐藏 */
await page.evaluate(() => { window.__EVXL_DESKTOP__ = false; window.__EVXL_TEST__.paintRecLight(); });
await page.waitForTimeout(150);
console.log('WEB HIDDEN:', await page.locator('#live').isHidden());

console.log('ERRORS:', errs.length ? errs.join(' || ') : 'none');
await browser.close();
