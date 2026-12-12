import { createRequire } from 'node:module';
const require = createRequire('F:/Manus/aim/evxl-dashboard-rust/package.json');
const { chromium } = require('playwright-core');
const ACC = [{playerId:'76561198204010675',name:'KiryuZ',vanity:'KiryuZ'},{playerId:'76561198320332604',name:'Koslp',vanity:'Koslp'},{playerId:'76561199192867433',name:'Zbbbbn',vanity:'Zbbbbn'}];
const b = await chromium.launch({ executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe', headless:true });
const ctx = await b.newContext({ viewport:{width:390,height:844}, deviceScaleFactor:2, isMobile:true, hasTouch:true });
const p = await ctx.newPage();
await p.goto('http://127.0.0.1:8099/', {waitUntil:'domcontentloaded'});
await p.evaluate(a=>{localStorage.setItem('evxl.accounts.v1',JSON.stringify(a));localStorage.setItem('evxl.cfg.v1',JSON.stringify({playerId:a[0].playerId}));},ACC);
await p.reload({waitUntil:'domcontentloaded'});
await new Promise(r=>setTimeout(r,1800));
const s1 = await p.evaluate(()=>({rows:document.querySelectorAll('#dbg-accounts .acct').length, dbg:!!document.getElementById('dbg-accounts'), setPage:!!document.querySelector('.set-page'), body:document.body.innerText.slice(0,120).replace(/\n+/g,'|')}));
console.log('BEFORE CLICK', JSON.stringify(s1));
try { await p.locator('#btn-settings').click({timeout:3000}); } catch(e) { console.log('CLICK FAIL', e.message.slice(0,120)); }
await new Promise(r=>setTimeout(r,900));
const s2 = await p.evaluate(()=>({rows:document.querySelectorAll('#dbg-accounts .acct').length, scr:document.getElementById('scr-settings')?.className, html:(document.getElementById('dbg-accounts')||{}).innerHTML?.slice(0,180)}));
console.log('AFTER CLICK', JSON.stringify(s2));
await p.screenshot({path:'shots/acct-del-390.png', fullPage:false});
await b.close();
