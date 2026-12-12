import { createRequire } from 'node:module';
const require = createRequire('F:/Manus/aim/evxl-dashboard-rust/package.json');
const { chromium } = require('playwright-core');
const b = await chromium.launch({ executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe', headless:true });
const p = await (await b.newContext({viewport:{width:1440,height:900}})).newPage();
await p.goto('http://127.0.0.1:8098/', {waitUntil:'domcontentloaded'});
await p.evaluate(()=>{localStorage.setItem('evxl.accounts.v1',JSON.stringify([{playerId:'76561198204010675',name:'KiryuZ',vanity:'KiryuZ'}]));localStorage.setItem('evxl.cfg.v1',JSON.stringify({playerId:'76561198204010675'}));});
await p.reload({waitUntil:'domcontentloaded'});
await new Promise(r=>setTimeout(r,2500));
const diag = await p.evaluate(()=>({
  snap: !!window.EVXL_SNAPSHOT,
  snapAccounts: window.EVXL_SNAPSHOT ? (window.EVXL_SNAPSHOT.accounts||[]).length : 0,
  welcomeHidden: document.querySelector('.welcome') ? document.querySelector('.welcome').hasAttribute('hidden') : 'no-el',
  tabs: [...document.querySelectorAll('#main-nav button, .rail button')].map(b=>b.id).slice(0,10),
  active: document.querySelector('.screen.is-active')?.id,
  rows: document.querySelectorAll('.tr-row').length,
}));
console.log(JSON.stringify(diag));
await p.screenshot({path:'shots/diag-tags.png'});
await b.close();
