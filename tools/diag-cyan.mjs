import { createRequire } from 'module';
const require = createRequire('F:/Manus/aim/evxl-dashboard-rust/package.json');
const { chromium } = require('playwright-core');
const b = await chromium.connectOverCDP('http://127.0.0.1:9229');
const p = b.contexts()[0].pages()[0];
const tabs = ['overview','skills','results','train','history','rankings'];
for (const t of tabs) {
  await p.evaluate((id) => document.getElementById('tab-'+id)?.click(), t);
  await p.waitForTimeout(900);
  const list = await p.evaluate(() => {
    const hits = [];
    for (const e of document.querySelectorAll('body *')) {
      const c = getComputedStyle(e); const r = e.getBoundingClientRect();
      if (r.width < 4 || r.height < 2) continue;
      const s = c.backgroundColor + ' ' + c.backgroundImage;
      if (/77, 227, 255|56, 189, 248|34, 211, 238/.test(s)) {
        hits.push({ cls: (e.className && String(e.className).slice(0,40)) || e.tagName, area: Math.round(r.width*r.height), bg: c.backgroundColor, img: c.backgroundImage.slice(0,50) });
      }
    }
    hits.sort((a,b)=>b.area-a.area);
    return hits.slice(0,12);
  });
  console.log('##', t); for (const h of list) console.log(h.area, h.cls, '|', h.bg, '|', h.img.slice(0,40));
}
await b.close().catch(()=>{});
