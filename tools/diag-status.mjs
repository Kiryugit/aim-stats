import { createRequire } from 'module';
const require = createRequire('F:/Manus/aim/evxl-dashboard-rust/package.json');
const { chromium } = require('playwright-core');

const browser = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--disable-gpu'] });
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: 2 });
await page.goto('http://127.0.0.1:8098/', { waitUntil: 'load' });
await page.waitForTimeout(700);
await page.evaluate(() => new Promise((res) => {
  if (window.EVXL_SNAPSHOT) return res(1);
  const s = document.createElement('script'); s.src = 'data/snapshot.js'; s.onload = () => res(1); document.body.appendChild(s);
}));
await page.waitForTimeout(300);
await page.evaluate(() => document.getElementById('wl-owner')?.click());
await page.waitForTimeout(1400);

const states = [['ok', '实时数据'], ['warn', '快照数据'], ['loading', '同步中'], ['error', '同步失败']];
const out = {};
for (const [k, label] of states) {
  out[k] = await page.evaluate(([kk, lb]) => {
    const s = document.getElementById('status');
    s.className = 'status is-' + kk;
    document.getElementById('status-txt').textContent = lb;
    const i = s.querySelector('i');
    const cs = getComputedStyle(i);
    return { anim: cs.animationName, dur: cs.animationDuration, bg: cs.backgroundColor, shadow: cs.boxShadow !== 'none' };
  }, [k, label]);
}
console.log(JSON.stringify(out, null, 1));

// 两张对照图：实时 / 快照，都只裁侧栏卡片
const card = page.locator('#side-acts');
for (const [k, label, file] of [['ok', '实时数据', 'shots/st-ok.png'], ['warn', '快照数据', 'shots/st-warn.png']]) {
  await page.evaluate(([kk, lb]) => {
    const s = document.getElementById('status');
    s.className = 'status is-' + kk;
    document.getElementById('status-txt').textContent = lb;
  }, [k, label]);
  await page.waitForTimeout(350);
  await card.screenshot({ path: file });
}
await browser.close();
console.log('SHOTS DONE');
