import { createRequire } from 'module';
const require = createRequire('F:/Manus/aim/evxl-dashboard-rust/package.json');
const { chromium } = require('playwright-core');
const b = await chromium.connectOverCDP('http://127.0.0.1:9229');
const p = b.contexts()[0].pages()[0];
console.log(p.url());
console.log(await p.evaluate(() => JSON.stringify({ sidebar: !!document.getElementById('sidebar'), tabs: !!document.getElementById('tabs'), active: document.querySelector('#tabs .tab.is-active')?.id || null, body: document.body.className })));
await b.close().catch(()=>{});
