import { createRequire } from 'node:module';
const require = createRequire('F:/Manus/aim/evxl-dashboard-rust/package.json');
const { chromium } = require('playwright-core');
const b = await chromium.launch({ executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe', headless:true });
const p = await (await b.newContext({viewport:{width:1200,height:300}})).newPage();
await p.goto('file:///F:/Manus/aim/evxl-dashboard/shots/tag-preview.html');
await new Promise(r=>setTimeout(r,500));
const hits = await p.evaluate(()=>{
  const out=[];
  const walk=(list, media)=>{ for(const r of list){ if(r.cssRules){ walk(r.cssRules, r.conditionText || media); } else if(r.selectorText && r.selectorText.includes('.tags') && /display\s*:\s*none/.test(r.cssText)) { out.push({sel:r.selectorText.slice(0,120), media:media||'-'}); } } };
  for(const sh of document.styleSheets){ let rs; try{ rs=sh.cssRules; }catch(e){ continue; } if(rs) walk(rs,''); }
  return out;
});
console.log('display:none 命中:', JSON.stringify(hits));
await b.close();
