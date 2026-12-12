import { createRequire } from 'module';
const require = createRequire('F:/Manus/aim/evxl-dashboard-rust/package.json');
const { chromium } = require('playwright-core');
const b = await chromium.launch({ channel:'chrome', headless:true });
const ctx = await b.newContext({ viewport:{width:760,height:1200}, deviceScaleFactor:1, colorScheme:'dark' });
const p = await ctx.newPage();
await p.goto('http://127.0.0.1:8098/?sp='+Date.now(),{waitUntil:'load'});
const ok = await p.evaluate(()=>{
  if(!window.EVXL_SHARE) return 'no share';
  const cards=[
    {cn:'峰值实力',value:3854,rank:1467,population:461562,topPercent:0.32,progress:.56},
    {cn:'全面性',value:0.696,rank:1816,population:453536,topPercent:0.40,progress:.69},
    {cn:'经验总量',value:620,rank:2999,population:461562,topPercent:0.65,progress:.62},
    {cn:'平均表现',value:2.55,rank:1663,population:377937,topPercent:0.44,progress:.55}
  ];
  const axes=[
    {cn:'静态点击',action:'clicking',score:.95,played:true,topPercent:.13},
    {cn:'动态点击',action:'clicking',score:.55,played:true,topPercent:.49},
    {cn:'反应追踪',action:'tracking',score:.74,played:true,topPercent:.65},
    {cn:'精准追踪',action:'tracking',score:.86,played:true,topPercent:.16},
    {cn:'速度转火',action:'switching',score:.66,played:true,topPercent:.47},
    {cn:'精确转火',action:'switching',score:.38,played:true,topPercent:2.3},
    {cn:'移动',action:'movement',score:.45,played:true,topPercent:3.2}
  ];
  const plan=[{name:'kinTS Voltaic',score:56.1,target:57.7,reason:'短板 · 精确转火'},{name:'VT AngleStrafe Advanced',score:650,target:670,reason:'短板 · 移动'},{name:'VT AirStrafe Advanced',score:2819,target:2904,reason:'短板 · 移动'}];
  const cv=window.EVXL_SHARE.renderPortrait({player:{name:'KiryuZ',playerId:'76561198204010675',scenarios:243,publication:'20261212T233200Z'},cards,radarAxes:axes,plan,stamp:'2026.12.12'});
  document.body.innerHTML='';
  document.body.style.cssText='margin:0;background:#000;display:flex;align-items:center;justify-content:center;height:100vh';
  cv.style.width='540px'; cv.style.height='960px'; document.body.appendChild(cv);
  return cv.width+'x'+cv.height;
});
console.log(ok);
await p.waitForTimeout(300);
await p.screenshot({path:'shots/u4-share-portrait.png'});
await b.close();
