import fs from 'node:fs';
const logPos = (p) => (Math.log10(Math.min(1, Math.max(1e-4, p))) + 4) / 4;
const pcts = [0.0011,0.0013,0.0016,0.0029,0.0031,0.0033,0.0036,0.0038,0.0042,0.0046,0.0049,0.0055,0.0061,0.0065,0.0072,0.0081,0.009,0.011,0.014,0.018,0.023,0.029,0.037,0.048,0.062,0.081,0.11,0.16,0.23,0.31,0.54];
const names = ['Micro tracking','Wide wall','1 wall','Air Angelic','Ground Plaza','Smoothbot','Verticle','Pasu','Bounce','Control'];
const dots = pcts.map((p,i)=>`<i class="niche-dot" style="left:${(logPos(p)*100).toFixed(2)}%" title="${names[i%10]} · Top ${(p*100).toFixed(2)}%"></i>`).join('');
const bars = pcts.map((p,i)=>`<i class="${i===0?'is-best':i===pcts.length-1?'is-worst':''}" style="height:${Math.max(10, (1-logPos(p))*100).toFixed(1)}%"></i>`).join('');
const ring = (p)=>`<i class="niche-ring" style="--p:${Math.round(logPos(p)*360)}deg"></i>`;
const row = (k,cls,nm,sub,right,rank,r)=>`<div class="niche-row"><span class="nir-k ${cls}">${k}</span><span class="nir-v"><b>${nm}</b><i>${sub}</i></span><span class="nir-s">${r||''}<span class="nir-tx"><b>${right||''}</b>${rank?`<i>${rank}</i>`:''}</span></span></div>`;
const seg = (on)=>`<div class="niche-seg"><button class="${on==='a'?'is-on':''}">轴</button><button class="${on==='b'?'is-on':''}">谱</button><button class="${on==='c'?'is-on':''}">表</button></div>`;
const head = (on)=>`<div class="panel-head"><div class="panel-title">强项与短板<span class="pt-en">NICHE</span></div><div class="panel-tools"><span class="hint">31 个细分标签</span>${seg(on)}</div></div>`;
const rowsHtml = (r)=>`<div class="niche-rows">${row('最强','is-best','Micro tracking','控制追踪','Top 0.11%','#311',r?ring(0.0011):'')}${row('最弱','is-worst','Predetermined spawns','精准追踪','Top 54%','#2,499',r?ring(0.54):'')}${row('家族','','Angelic','8 场景 · 最好 #45','','',null)}</div>`;
const more = `<div class="niche-more">另有 2 个 Top 1% 内的强项：Wide wall · 1 wall</div>`;
const A = `<div class="panel">${head('a')}<div class="niche-axis"><span class="niche-axis-line"></span>${dots}</div><div class="niche-axis-ends"><span>Top 0.01%</span><span>Top 100%</span></div>${rowsHtml(false)}${more}</div>`;
const B = `<div class="panel">${head('b')}<div class="niche-bars">${bars}</div>${rowsHtml(false)}${more}</div>`;
const C = `<div class="panel">${head('c')}${rowsHtml(true)}${more}</div>`;
fs.writeFileSync('shots/niche-modes.html', `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>NICHE 三视图</title><link rel="stylesheet" href="../css/style.css"><link rel="stylesheet" href="../css/theme.css"><link rel="stylesheet" href="../css/next.css"><style>body{padding:30px;background:#05080d}.panel{margin-bottom:18px;max-width:560px;padding:16px 18px}</style></head><body data-skin="next" data-theme="v2"><main id="scr-overview">${A}${B}${C}</main></body></html>`);
console.log('written');

