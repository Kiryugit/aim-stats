import { createRequire } from 'module';
const require = createRequire('F:/Manus/aim/evxl-dashboard-rust/package.json');
const { chromium } = require('playwright-core');
const browser = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--disable-gpu'] });
const page = await browser.newPage({ viewport: { width: 1560, height: 980 } });
await page.goto('http://127.0.0.1:8098/', { waitUntil: 'load' });
await page.waitForTimeout(500);
await page.evaluate(() => new Promise((res) => {
  if (window.EVXL_SNAPSHOT) return res(1);
  const s = document.createElement('script'); s.src = 'data/snapshot.js'; s.onload = () => res(1); document.body.appendChild(s);
}));
await page.waitForTimeout(200);
await page.evaluate(() => document.getElementById('wl-owner')?.click());
await page.waitForTimeout(900);
await page.evaluate(() => document.getElementById('btn-settings')?.click());
await page.waitForTimeout(700);
const out = await page.evaluate(() => {
  const hd = document.querySelector('.set-hd-l');
  const k = document.querySelector('.set-kicker');
  const t = document.querySelector('.set-hd-t');
  const g = (el) => { const s = getComputedStyle(el); return { tag: el.tagName, cls: el.className, disp: s.display, dir: s.flexDirection, pos: s.position, fs: s.fontSize, mt: s.marginTop, mb: s.marginBottom, before: getComputedStyle(el, '::before').content }; };
  return { hd: g(hd), k: g(k), t: g(t), rects: [hd, k, t].map((e) => { const r = e.getBoundingClientRect(); return [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)]; }), html: hd.outerHTML.slice(0, 200) };
});
console.log(JSON.stringify(out, null, 1));
await browser.close();
