import { createRequire } from 'module';
import fs from 'fs';
const require = createRequire('F:/Manus/aim/evxl-dashboard-rust/package.json');
const { chromium } = require('playwright-core');
const b = await chromium.connectOverCDP('http://127.0.0.1:9229');
const p = b.contexts()[0].pages()[0];
const cdp = await p.context().newCDPSession(p);
const shot = async (n) => { const { data } = await cdp.send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync('shots/'+n, Buffer.from(data,'base64')); };
console.log('url ' + p.url());
for (const t of ['overview','skills','results','train','history','rankings']) {
  await p.evaluate((x) => { const el = document.getElementById('tab-'+x); if (el) el.click(); }, t);
  await p.waitForTimeout(900);
  await shot(`pre-${t}.png`);
}
await p.evaluate(() => document.getElementById('btn-settings')?.click());
await p.waitForTimeout(900);
await shot('pre-settings.png');
await b.close().catch(()=>{});
