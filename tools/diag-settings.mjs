/* 一次性诊断：设置页到底停在哪 */
import { createRequire } from 'node:module';
const require = createRequire('F:/Manus/aim/evxl-dashboard-rust/package.json');
const { chromium } = require('playwright-core');

const PORT = 8099;
const ACCOUNTS = [
  { playerId: '76561198204010675', name: 'KiryuZ', vanity: 'KiryuZ' },
  { playerId: '76561198320332604', name: 'Koslp', vanity: 'Koslp' },
  { playerId: '76561199192867433', name: 'Zbbbbn', vanity: 'Zbbbbn' },
];

const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
const p = await ctx.newPage();
const logs = [];
p.on('console', (m) => logs.push('CONSOLE ' + m.type() + ': ' + m.text()));
p.on('pageerror', (e) => logs.push('PAGEERROR: ' + e.message));

await p.goto('http://127.0.0.1:' + PORT + '/', { waitUntil: 'domcontentloaded' });
await p.evaluate((a) => {
  localStorage.setItem('evxl.accounts.v1', JSON.stringify(a));
  localStorage.setItem('evxl.cfg.v1', JSON.stringify({ playerId: a[0].playerId }));
}, ACCOUNTS);
await p.goto('http://127.0.0.1:' + PORT + '/#/settings', { waitUntil: 'domcontentloaded' });
await new Promise((r) => setTimeout(r, 1600));

const info = await p.evaluate(() => {
  const scr = [...document.querySelectorAll('[id^="scr-"]')].map((e) => ({ id: e.id, hidden: e.hidden, cls: e.className, vis: e.offsetParent !== null }));
  return {
    hash: location.hash,
    title: document.title,
    dbgAccounts: !!document.getElementById('dbg-accounts'),
    dbgAccountsHTML: (document.getElementById('dbg-accounts') || {}).innerHTML || '',
    setPage: document.querySelectorAll('.set-page').length,
    screens: scr,
    bodyStart: document.body.innerText.slice(0, 260).replace(/\n+/g, ' | '),
  };
});
console.log(JSON.stringify(info, null, 2));
console.log('--- logs ---');
console.log(logs.slice(0, 20).join('\n'));
await p.screenshot({ path: 'F:/Manus/aim/evxl-dashboard/shots/diag-settings.png', fullPage: false });
await b.close();
