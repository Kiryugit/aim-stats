import { createRequire } from 'module';
const require = createRequire('F:/Manus/aim/evxl-dashboard-rust/package.json');
const { chromium } = require('playwright-core');
const b = await chromium.launch({ channel:'chrome', headless:true });
const ctx = await b.newContext({ viewport:{width:1600,height:1000}, deviceScaleFactor:1.5, colorScheme:'dark' });
const p = await ctx.newPage();
p.on('console', m => { if (m.type()==='error') console.log('ERR', m.text().slice(0,180)); });
await p.goto('http://127.0.0.1:8098/?v='+Date.now(), { waitUntil:'load', timeout:30000 });
await p.waitForSelector('#wl-owner',{timeout:15000}).catch(()=>{});
await p.click('#wl-owner').catch(()=>{});
await p.waitForSelector('.identity .name',{timeout:20000}).catch(()=>{});
await p.waitForTimeout(3000);
await p.evaluate(()=>document.getElementById('btn-settings')?.click());
await p.waitForTimeout(700);
await p.evaluate(()=>document.querySelector('#set-nav [data-goto="ctx"]')?.click());
await p.waitForTimeout(600);
console.log('nav', await p.evaluate(()=>[...document.querySelectorAll('#set-nav [data-goto]')].map(b=>b.textContent.trim())));
console.log('blocks', await p.evaluate(()=>[...document.querySelectorAll('#ctx-order .ord-block-h b')].map(b=>b.textContent.trim())));
await p.screenshot({path:'shots/ctx-order-settings.png'});
// move 复制与打开 to top
for (let i=0;i<4;i++) {
  const btn = await p.$('#ctx-order .ord-block[data-block="copy"] [data-ctx-block="up"]');
  if (!btn) { console.log('no copy up button at', i); break; }
  await btn.click();
  await p.waitForTimeout(80);
}
console.log('after', await p.evaluate(()=>[...document.querySelectorAll('#ctx-order .ord-block-h b')].map(b=>b.textContent.trim())));
console.log('cfg', await p.evaluate(()=>{try{return JSON.parse(localStorage.getItem('evxl.cfg.v1')).ctxOrder}catch(e){return String(e)}}));
// synthetic plan context menu
await p.evaluate(()=>{
  const host=document.querySelector('#scr-train');
  let b=document.createElement('button');
  b.setAttribute('data-act','plan-done'); b.dataset.name='TEST SCENE';
  host.appendChild(b);
  const r=b.getBoundingClientRect();
  b.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:r.left+20,clientY:r.top+20}));
});
await p.waitForTimeout(400);
console.log('menu', await p.evaluate(()=>[...document.querySelectorAll('.ctx > *')].map(n=>n.classList.contains('ctx-sep')?'---':n.textContent.trim())));
await p.screenshot({path:'shots/ctx-order-plan-menu.png'});
// reset
await p.evaluate(()=>document.querySelector('#dbg-ctx-reset')?.click());
await p.waitForTimeout(400);
console.log('reset', await p.evaluate(()=>[...document.querySelectorAll('#ctx-order .ord-block-h b')].map(b=>b.textContent.trim())));
console.log('resetCfg', await p.evaluate(()=>{try{return JSON.parse(localStorage.getItem('evxl.cfg.v1')).ctxOrder}catch(e){return String(e)}}));
await b.close();
