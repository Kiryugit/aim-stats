/* 冒烟：7 个页面 × 3 档视口，截图 + 横向溢出 + 控制台错误。
   跑法：node tools/smoke-pages.mjs
*/
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import fs from 'node:fs';

const require = createRequire('F:/Manus/aim/evxl-dashboard-rust/package.json');
const { chromium } = require('playwright-core');

const ROOT = 'F:/Manus/aim/evxl-dashboard';
const PORT = 8098;
const OUT = ROOT + '/shots/smoke';
fs.mkdirSync(OUT, { recursive: true });

const TABS = ['overview', 'skills', 'results', 'train', 'history', 'rankings'];
const ACCOUNTS = [
  { playerId: '76561198204010675', name: 'KiryuZ', vanity: 'KiryuZ' },
  { playerId: '76561198320332604', name: 'Koslp', vanity: 'Koslp' },
];

const srv = spawn(process.execPath, ['server.js', '--port=' + PORT], { cwd: ROOT, stdio: 'ignore' });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const report = [];
let failed = 0;

(async () => {
  await wait(1800);
  const browser = await chromium.launch({
    executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
    headless: true,
  });
  try {
    for (const [tag, w, h] of [['1440', 1440, 900], ['900', 900, 800], ['390', 390, 844]]) {
      const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
      const page = await ctx.newPage();
      const errs = [];
      page.on('pageerror', (e) => errs.push(e.message));
      page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 120)); });

      await page.goto('http://127.0.0.1:' + PORT + '/', { waitUntil: 'domcontentloaded' });
      await page.evaluate((a) => {
        localStorage.setItem('evxl.accounts.v1', JSON.stringify(a));
        localStorage.setItem('evxl.cfg.v1', JSON.stringify({ playerId: a[0].playerId }));
      }, ACCOUNTS);
      await page.reload({ waitUntil: 'domcontentloaded' });
      await wait(1500);

      for (const tab of TABS) {
        await page.evaluate((t) => {
          const b = document.getElementById('tab-' + t);
          if (b) b.click();
          else window.EVXL_APP?.switchTab?.(t);
        }, tab);
        await wait(650);
        const m = await page.evaluate(() => {
          const de = document.documentElement;
          const over = de.scrollWidth - de.clientWidth;
          const active = [...document.querySelectorAll('.screen')].find((s) => s.classList.contains('is-active'));
          return { over, active: active ? active.id : null, text: active ? active.innerText.length : 0 };
        });
        if (m.over > 1) failed++;
        report.push({ vp: tag, tab, ...m, errs: errs.length });
        await page.screenshot({ path: `${OUT}/${tag}-${tab}.png` });
      }

      // 设置页：单独点，账号列表要渲染
      await page.evaluate(() => { const b = document.getElementById('btn-settings'); if (b) b.click(); });
      await wait(700);
      const setm = await page.evaluate(() => {
        const de = document.documentElement;
        return {
          over: de.scrollWidth - de.clientWidth,
          rows: document.querySelectorAll('#dbg-accounts .acct').length,
          h: (document.querySelector('.set-page') || {}).offsetHeight || 0,
        };
      });
      if (setm.over > 1 || setm.rows < 2) failed++;
      report.push({ vp: tag, tab: 'settings', ...setm, errs: errs.length });
      await page.screenshot({ path: `${OUT}/${tag}-settings.png` });
      await ctx.close();
    }
  } finally {
    await browser.close();
    srv.kill();
  }

  console.log('vp     tab        overflow  rows  active        errs');
  for (const r of report) {
    const flag = r.over > 1 ? ' !!' : '';
    console.log(`${r.vp.padEnd(6)} ${String(r.tab).padEnd(10)} ${String(r.over).padStart(8)}${flag}  ${String(r.rows ?? '').padStart(4)}  ${String(r.active || '-').padEnd(13)} ${r.errs}`);
  }
  console.log(failed ? `FAILED checks: ${failed}` : 'ALL PASS');
  fs.writeFileSync(OUT + '/report.json', JSON.stringify(report, null, 2));
})().catch((e) => { console.error(e); srv.kill(); process.exit(1); });
