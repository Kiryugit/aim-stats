import { createRequire } from 'module';
const require = createRequire('F:/Manus/aim/evxl-dashboard-rust/package.json');
const { chromium } = require('playwright-core');
const b = await chromium.connectOverCDP('http://127.0.0.1:9229');
const p = b.contexts()[0].pages()[0];
for (const t of ['skills','results','train','history','rankings']) {
  await p.evaluate((id)=>document.getElementById('tab-'+id)?.click(), t);
  await p.waitForTimeout(600);
  const html = await p.evaluate((id)=>document.getElementById('scr-'+id).innerHTML.slice(0,500), t);
  console.log('##',t,'\n',html.replace(/\s+/g,' ').slice(0,480),'\n');
}
await b.close().catch(()=>{});
