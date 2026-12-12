/* 验证：设置页账号行的删除键是否还在错位。
   复用 rust 版工程里的 playwright-core，指向本机 Chrome。
   跑法：node tools/shot-acct-del.mjs            */
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import fs from 'node:fs';

const require = createRequire('F:/Manus/aim/evxl-dashboard-rust/package.json');
const { chromium } = require('playwright-core');

const ROOT = 'F:/Manus/aim/evxl-dashboard';
const PORT = 8099;
const OUT = ROOT + '/shots';
fs.mkdirSync(OUT, { recursive: true });

const ACCOUNTS = [
  { playerId: '76561198204010675', name: 'KiryuZ', vanity: 'KiryuZ' },
  { playerId: '76561198320332604', name: 'Koslp', vanity: 'Koslp' },
  { playerId: '76561199192867433', name: 'Zbbbbn', vanity: 'Zbbbbn' },
];

let srv = null;
function startServer() {
  srv = spawn(process.execPath, ['server.js', '--port=' + PORT], { cwd: ROOT, stdio: 'ignore' });
}

async function settle(ms) { return new Promise((r) => setTimeout(r, ms)); }

async function measure(page, tag) {
  const m = await page.evaluate(() => {
    const row = document.querySelector('#dbg-accounts .acct');
    if (!row) return { error: 'no row' };
    const b = row.querySelector('.del');
    const rb = b.getBoundingClientRect();
    const rr = row.getBoundingClientRect();
    const cb = getComputedStyle(b);
    const cr = getComputedStyle(row);
    const lh = parseFloat(cb.lineHeight) || parseFloat(cb.fontSize) || 10;
    return {
      text: b.textContent.trim(),
      cls: b.className,
      del: { w: +rb.width.toFixed(1), h: +rb.height.toFixed(1), top: +rb.top.toFixed(1), right: +rb.right.toFixed(1) },
      row: { h: +rr.height.toFixed(1), top: +rr.top.toFixed(1), right: +rr.right.toFixed(1) },
      cols: cr.gridTemplateColumns,
      rowsCount: Math.round(rr.height / 42),
      delOutsideRow: rb.top > rr.top + rr.height - 4,
      lines: Math.round(rb.height / lh),
      noWrap: cb.whiteSpace,
    };
  });
  console.log('[' + tag + '] ' + JSON.stringify(m));
  return m;
}

async function shot(page, tag) {
  const row = page.locator('#dbg-accounts .acct').first();
  await row.screenshot({ path: OUT + '/acct-del-' + tag + '.png' });
}

(async () => {
  startServer();
  await settle(1800);
  const browser = await chromium.launch({
    executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
    headless: true,
  });
  const results = {};
  try {
    for (const [tag, vw, vh] of [['1440', 1440, 900], ['900', 900, 800], ['390', 390, 844]]) {
      const ctx = await browser.newContext({ viewport: { width: vw, height: vh }, deviceScaleFactor: 2 });
      const page = await ctx.newPage();
      await page.goto('http://127.0.0.1:' + PORT + '/', { waitUntil: 'domcontentloaded' });
      await page.evaluate((a) => {
        localStorage.setItem('evxl.accounts.v1', JSON.stringify(a));
        localStorage.setItem('evxl.cfg.v1', JSON.stringify({ playerId: a[0].playerId }));
      }, ACCOUNTS);
      await page.reload({ waitUntil: 'domcontentloaded' });
      await settle(1600);
      await page.evaluate(() => { const b = document.getElementById('btn-settings'); if (b) b.click(); });
      await settle(700);

      const rowCount = await page.locator('#dbg-accounts .acct').count();
      console.log('[' + tag + '] account rows: ' + rowCount);
      if (!rowCount) { results[tag] = { error: 'no accounts rendered' }; await ctx.close(); continue; }

      const before = await measure(page, tag + ' before');
      await page.locator('#dbg-accounts .acct').first().locator('.del').click({ force: true });
      await settle(250);
      const armed = await measure(page, tag + ' armed');
      await shot(page, tag);
      results[tag] = { before, armed };
      await ctx.close();
    }
  } finally {
    await browser.close();
    if (srv) srv.kill();
  }
  fs.writeFileSync(OUT + '/acct-del-report.json', JSON.stringify(results, null, 2));
  console.log('done -> shots/acct-del-*.png');
})().catch((e) => { console.error(e); if (srv) srv.kill(); process.exit(1); });
