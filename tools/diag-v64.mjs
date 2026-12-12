import { createRequire } from 'module';
const require = createRequire('F:/Manus/aim/evxl-dashboard-rust/package.json');
const { chromium } = require('playwright-core');
const browser = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--disable-gpu'] });
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
await page.goto('http://127.0.0.1:8098/', { waitUntil: 'load' });
await page.waitForTimeout(800);
await page.evaluate(() => new Promise((res) => {
  if (window.EVXL_SNAPSHOT) return res(1);
  const s = document.createElement('script'); s.src = 'data/snapshot.js'; s.onload = () => res(1); document.head.appendChild(s);
}));
await page.waitForTimeout(250);
await page.evaluate(() => document.getElementById('wl-owner')?.click());
await page.waitForSelector('#scr-overview .niche-fam', { timeout: 25000 });
await page.waitForTimeout(700);

const a = await page.evaluate(() => {
  const el = document.getElementById('live');
  const T = window.__EVXL_TEST__;
  window.__EVXL_DESKTOP__ = true;
  T.state.local = { ok: true, dir: 'x', newest: '2026-12-12 18:40', kovaak: true };
  const before = { hidden: el.hidden, html: el.innerText, hasFn: typeof T.paintLive };
  T.paintLive();
  return {
    before,
    after: { hidden: el.hidden, html: el.innerText, cls: el.className },
    desktopFlag: window.__EVXL_DESKTOP__,
    cssDisplay: getComputedStyle(el).display
  };
});
console.log(JSON.stringify(a, null, 1));

const b = await page.evaluate(() => {
  const btn = document.querySelector('#scr-overview .nf-toggle');
  const list = document.querySelector('#scr-overview .nf-list');
  const lbl = btn.querySelector('.nf-t-txt');
  const log = [];
  const orig = btn.addEventListener;
  // 先看两次真实 click 的行为
  const snap = (t) => log.push(t + ' hidden=' + list.hidden + ' label=' + lbl.textContent + ' cls=' + btn.parentNode.className);
  snap('start');
  btn.click();
  snap('after1');
  btn.click();
  snap('after2');
  return log;
});
console.log('SYNTH:', JSON.stringify(b));

// 真实鼠标点一次，看 label
const fam = page.locator('#scr-overview .niche-fam');
await fam.scrollIntoViewIfNeeded();
await page.waitForTimeout(200);
const t0 = await page.locator('#scr-overview .nf-t-txt').innerText();
await page.locator('#scr-overview .nf-toggle').click();
await page.waitForTimeout(300);
const t1 = await page.locator('#scr-overview .nf-t-txt').innerText();
const open1 = !(await page.locator('#scr-overview .nf-list').isHidden());
await page.locator('#scr-overview .nf-toggle').click();
await page.waitForTimeout(300);
const t2 = await page.locator('#scr-overview .nf-t-txt').innerText();
const open2 = !(await page.locator('#scr-overview .nf-list').isHidden());
console.log('REAL:', t0, '->', t1, '(open', open1, ') ->', t2, '(open', open2, ')');
await browser.close();
