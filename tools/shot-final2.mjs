import { createRequire } from 'module';
import fs from 'fs';
const require = createRequire('F:/Manus/aim/evxl-dashboard-rust/package.json');
const { chromium } = require('playwright-core');
const browser = await chromium.connectOverCDP('http://127.0.0.1:9229');
const page = browser.contexts()[0].pages()[0];
const cdp = await page.context().newCDPSession(page);
const shot = async (p) => { const { data } = await cdp.send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(p, Buffer.from(data, 'base64')); };
for (const [tab, file] of [['bg','app-bg-final.png'], ['data','app-data-final.png'], ['more','app-more-final.png']]) {
  await page.evaluate((t) => document.querySelector(`#set-nav [data-goto="${t}"]`).click(), tab);
  await page.waitForTimeout(500);
  await shot('shots/' + file);
}
await browser.close().catch(()=>{});
