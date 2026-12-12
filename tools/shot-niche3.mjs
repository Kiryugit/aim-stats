/* NICHE 分档带验证：1440 / 1920 两视口，量高度、档位、chip 数 */
import { createRequire } from 'module';
const require = createRequire('F:/Manus/aim/evxl-dashboard-rust/package.json');
const { chromium } = require('playwright-core');

const browser = await chromium.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
  args: ['--disable-gpu']
});

for (const vp of [{ width: 1440, height: 1000, tag: '1440' }, { width: 1920, height: 1080, tag: '1920' }]) {
  const page = await browser.newPage({ viewport: vp });
  page.on('pageerror', (e) => console.log('[ERR]', e.message));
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
    const p = document.querySelector('#scr-overview .niche-panel');
    if (!p) return null;
    const bottom = document.querySelector('#scr-overview .ov-bottom');
    const rows = [...p.querySelectorAll('.tier-row')].map((r) => ({
      k: r.querySelector('.tier-k')?.textContent,
      n: r.querySelectorAll('.tier-chip').length,
      h: Math.round(r.getBoundingClientRect().height)
    }));
    const foot = p.querySelector('.niche-foot');
    return {
      panelH: Math.round(p.getBoundingClientRect().height),
      bottomH: bottom ? Math.round(bottom.getBoundingClientRect().height) : 0,
      align: bottom ? getComputedStyle(bottom).alignItems : '',
      gapAfterFoot: foot ? Math.round(p.getBoundingClientRect().bottom - foot.getBoundingClientRect().bottom) : -1,
      rows,
      chipTotal: p.querySelectorAll('.tier-chip').length
    };
  });
  console.log(vp.tag, JSON.stringify(info));
  await page.evaluate(() => document.querySelector('#scr-overview .niche-panel')?.scrollIntoView({ block: 'center' }));
  await page.waitForTimeout(350);
  await page.screenshot({ path: `shots/niche3-${vp.tag}.png`, fullPage: false });
  await page.close();
}

await browser.close();
