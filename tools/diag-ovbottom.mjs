/* 诊断：为什么 .ov-bottom 在宽视口下把 NICHE 拉高 */
import { createRequire } from 'module';
const require = createRequire('F:/Manus/aim/evxl-dashboard-rust/package.json');
const { chromium } = require('playwright-core');

const browser = await chromium.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
  args: ['--disable-gpu']
});

for (const vp of [{ width: 1920, height: 1080 }, { width: 1440, height: 1000 }]) {
  const page = await browser.newPage({ viewport: vp });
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
  await page.waitForSelector('#scr-overview .niche-panel', { timeout: 25000 }).catch(() => {});
  await page.waitForTimeout(800);

  const info = await page.evaluate(() => {
    const bottom = document.querySelector('#scr-overview .ov-bottom');
    const niche = document.querySelector('#scr-overview .niche-panel');
    const top = document.querySelector('#scr-overview .panel:last-child');
    const cs = bottom ? getComputedStyle(bottom) : null;
    const ncs = niche ? getComputedStyle(niche) : null;
    return {
      vp: innerWidth + 'x' + innerHeight,
      bottomDisplay: cs && cs.display,
      bottomAlign: cs && cs.alignItems,
      bottomH: bottom && Math.round(bottom.getBoundingClientRect().height),
      nicheH: niche && Math.round(niche.getBoundingClientRect().height),
      nicheAlignSelf: ncs && ncs.alignSelf,
      nicheMinH: ncs && ncs.minHeight,
      topH: top && Math.round(top.getBoundingClientRect().height),
      gridCols: cs && cs.gridTemplateColumns,
      /* 面板内部各段高度，看谁在撑 */
      parts: niche ? [...niche.children].map((c) => ({
        cls: c.className,
        h: Math.round(c.getBoundingClientRect().height)
      })) : []
    };
  });
  console.log(JSON.stringify(info, null, 1));

  /* 顺带把 labels 全量导出来，供新设计用 */
  const labels = await page.evaluate(() => {
    const rows = [];
    document.querySelectorAll('#scr-overview .niche-panel .niche-row').forEach((r) => {
      rows.push(r.textContent.replace(/\s+/g, ' ').trim());
    });
    return rows;
  });
  console.log('ROWS:', JSON.stringify(labels));
  await page.close();
}

await browser.close();
