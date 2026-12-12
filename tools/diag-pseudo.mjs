import { createRequire } from 'module';
const require = createRequire('F:/Manus/aim/evxl-dashboard-rust/package.json');
const { chromium } = require('playwright-core');
const b = await chromium.connectOverCDP('http://127.0.0.1:9229');
const p = b.contexts()[0].pages()[0];
const s = await p.evaluate(() => {
  const q=(sel,ps)=>{const e=document.querySelector(sel);if(!e)return null;const c=getComputedStyle(e,ps);return {content:c.content,bg:c.backgroundColor,bi:c.backgroundImage.slice(0,80),w:c.width,h:c.height,disp:c.display,left:c.left,top:c.top};};
  return { stBefore:q('#scr-overview .section-title','::before'), h2Before:q('#scr-overview .section-title h2','::before'), ptBefore:q('.panel-title','::before'), panelAfter:q('#scr-overview .panel:not(.identity)','::after'), identityAfter:q('.identity','::after') };
});
console.log(JSON.stringify(s, null, 1));
await b.close().catch(()=>{});
