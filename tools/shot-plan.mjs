/* v1.21.63：训练清单轮数 / 进度 / 右键验证 */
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
await page.waitForTimeout(700);

/* 清掉上一轮留在本机的清单配置，从默认状态开始 */
await page.evaluate(() => {
  ['evxl.planMeta.v1', 'evxl.planManual.v1', 'evxl.planDone.v1'].forEach((k) => localStorage.removeItem(k));
});

await page.evaluate(() => document.getElementById('tab-train')?.click());
await page.waitForSelector('#scr-train .dp-row', { timeout: 15000 }).catch(() => {});
await page.waitForTimeout(600);

const names = await page.evaluate(() => (window.__EVXL_TEST__.state.planItems || []).slice(0, 5));
console.log('PLAN ITEMS:', JSON.stringify(names));

/* 注入假的本地 stats：每个场景今天 2 局、历史 20 局 */
const injected = await page.evaluate((names) => {
  const scenes = names.map((n, i) => ({
    name: n, hash: 'h' + i, best: 100 + i, last: 100 + i,
    lastAt: '2026.12.12-10.0' + i + '.00', plays: 20 + i, today: i < 2 ? 3 : 1,
    avg10: 100, accuracy: 50, ttk: 0.2
  }));
  return window.__EVXL_TEST__.applyLocalPayload({
    ok: true, dir: 'mock', total: scenes.length, parsed: scenes.length,
    newest: '2026.12.12-10.05.00', scenes
  }).then(() => scenes.length);
}, names);
console.log('INJECTED:', injected);

await page.waitForTimeout(700);

const rows = () => page.evaluate(() => [...document.querySelectorAll('#scr-train .dp-row')].map((r) => ({
  nm: (r.querySelector('.dp-nm') || {}).textContent,
  rd: (r.querySelector('.dp-rounds') || {}).textContent.replace(/\s+/g, ''),
  w: (r.querySelector('.dp-bar > i') || {}).style && r.querySelector('.dp-bar > i').style.width,
  full: r.classList.contains('is-round-full')
})));
console.log('ROWS:', JSON.stringify(await rows(), null, 0));

const head = await page.evaluate(() => {
  const p = document.querySelector('#scr-train .dp-prog');
  const m = document.querySelector('#scr-train .dp-mode');
  return { prog: p && p.textContent.replace(/\s+/g, ' ').trim(), mode: m && m.textContent.trim() };
});
console.log('HEAD:', JSON.stringify(head));

/* 截一张：清单整体 */
await page.evaluate(() => document.querySelector('#scr-train .daily-plan')?.scrollIntoView({ block: 'center' }));
await page.waitForTimeout(400);
await page.screenshot({ path: 'shots/plan-1.png', fullPage: false });

/* 右键第一行 */
const first = await page.$('#scr-train .dp-row');
const box = await first.boundingBox();
await page.mouse.click(box.x + 120, box.y + box.height / 2, { button: 'right' });
await page.waitForTimeout(300);
const ctxItems = await page.evaluate(() => [...document.querySelectorAll('.ctx .ctx-i')].map((b) => (b.textContent || '').trim()));
console.log('CTX:', JSON.stringify(ctxItems));
await page.screenshot({ path: 'shots/plan-2-ctx.png', fullPage: false });

/* 关掉菜单，改一个目标轮数到 7，再看 */
await page.keyboard.press('Escape');
await page.evaluate((n) => window.__EVXL_TEST__.setPlanRounds(n, 7), names[0]);
await page.waitForTimeout(500);
console.log('AFTER 7:', JSON.stringify((await rows())[0]));

/* manual 模式：切过去，轮数应从 0 开始 */
await page.evaluate(() => window.__EVXL_TEST__.setPlanMode('manual'));
await page.waitForTimeout(500);
console.log('MANUAL:', JSON.stringify((await rows())[0]));

/* 手动 +1 */
await page.evaluate((n) => {
  document.querySelector(`#scr-train .dp-row[data-name="${n.replace(/"/g, '\\"')}"]`);
}, names[0]);
await page.evaluate((n) => window.__EVXL_TEST__.bumpPlanRound ? 1 : 0, names[0]);

/* 回到 daily 看一眼最终形态 */
await page.evaluate(() => window.__EVXL_TEST__.setPlanMode('daily'));
await page.waitForTimeout(400);
await page.screenshot({ path: 'shots/plan-3-final.png', fullPage: false });

await browser.close();
