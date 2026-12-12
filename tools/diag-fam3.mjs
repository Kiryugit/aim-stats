import { createRequire } from 'module';
const require = createRequire('F:/Manus/aim/evxl-dashboard-rust/package.json');
const { chromium } = require('playwright-core');
const browser = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--disable-gpu'] });
const page = await browser.newPage({ viewport: { width: 1440, height: 1080 } });
await page.goto('http://127.0.0.1:8098/', { waitUntil: 'load' });
await page.waitForTimeout(800);
await page.evaluate(() => new Promise((res) => {
  if (window.EVXL_SNAPSHOT) return res(1);
  const s = document.createElement('script'); s.src = 'data/snapshot.js'; s.onload = () => res(1); document.head.appendChild(s);
}));
await page.waitForTimeout(300);
await page.evaluate(() => document.getElementById('wl-owner')?.click());
await page.waitForSelector('#scr-overview .niche-fam', { timeout: 25000 });
await page.waitForTimeout(700);

const info = await page.evaluate(() => {
  const st = window.__EVXL_TEST__.state;
  const rows = st.results.rows;
  const ang = rows.filter((r) => /angelic/i.test(r.name)).map((r) => ({ n: r.name, fam: r.family, top: r.topPercent }));
  const anchor = rows.find((r) => r.name === 'Air Angelic 4 Voltaic Easy 70%');
  const sameFam = anchor ? rows.filter((r) => r.family === anchor.family).map((r) => r.name) : [];
  const sc = (st.scenarios || []).filter((s) => /angelic/i.test(s.name)).map((s) => ({ n: s.name, fam: s.family }));
  return { ang, anchorFam: anchor && anchor.family, sameFam, scCount: sc.length, sc: sc.slice(0, 12) };
});
console.log(JSON.stringify(info, null, 1).slice(0, 3000));

// 点击诊断
const diag = await page.evaluate(() => {
  const btn = document.querySelector('#scr-overview .nf-toggle');
  const list = document.querySelector('#scr-overview .nf-list');
  const out = { before: list.hidden };
  window.__nfLog = [];
  document.getElementById('main').addEventListener('click', (e) => {
    if (e.target.closest('.nf-toggle')) window.__nfLog.push('hiddenNow=' + document.querySelector('#scr-overview .nf-list').hidden);
  }, true);
  btn.click();
  out.after1 = document.querySelector('#scr-overview .nf-list').hidden;
  out.label1 = document.querySelector('#scr-overview .nf-t-txt').textContent;
  btn.click();
  out.after2 = document.querySelector('#scr-overview .nf-list').hidden;
  out.label2 = document.querySelector('#scr-overview .nf-t-txt').textContent;
  out.log = window.__nfLog;
  return out;
});
console.log('TOGGLE DIAG:', JSON.stringify(diag, null, 1));
await browser.close();
