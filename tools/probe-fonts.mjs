/* 量测：每页可见文本节点的字号直方图，列出 <11px 的样本。
   跑法：node tools/probe-fonts.mjs
*/
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';

const require = createRequire('F:/Manus/aim/evxl-dashboard-rust/package.json');
const { chromium } = require('playwright-core');
const ROOT = 'F:/Manus/aim/evxl-dashboard';
const PORT = 8096;
const srv = spawn(process.execPath, ['server.js', '--port=' + PORT], { cwd: ROOT, stdio: 'ignore' });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const TABS = ['overview', 'skills', 'results', 'train', 'history', 'rankings'];
const ACC = [{ playerId: '76561198204010675', name: 'KiryuZ', vanity: 'KiryuZ' }];

(async () => {
  await wait(1700);
  const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
  const p = await ctx.newPage();
  await p.goto('http://127.0.0.1:' + PORT + '/', { waitUntil: 'domcontentloaded' });
  await p.evaluate((a) => { localStorage.setItem('evxl.accounts.v1', JSON.stringify(a)); localStorage.setItem('evxl.cfg.v1', JSON.stringify({ playerId: a[0].playerId })); }, ACC);
  await p.reload({ waitUntil: 'domcontentloaded' });
  await wait(1500);

  const out = [];
  for (const tab of [...TABS, 'settings']) {
    if (tab === 'settings') await p.evaluate(() => document.getElementById('btn-settings')?.click());
    else await p.evaluate((t) => document.getElementById('tab-' + t)?.click(), tab);
    await wait(600);
    const r = await p.evaluate(() => {
      const root = [...document.querySelectorAll('.screen')].find((s) => s.classList.contains('is-active')) || document.body;
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      const hist = {};
      const samples = [];
      let total = 0;
      while (walker.nextNode()) {
        const n = walker.currentNode;
        const t = (n.textContent || '').trim();
        if (!t) continue;
        const el = n.parentElement;
        if (!el) continue;
        const cs = getComputedStyle(el);
        if (cs.display === 'none' || cs.visibility === 'hidden' || !el.offsetParent && el.tagName !== 'BODY') continue;
        const px = parseFloat(cs.fontSize);
        total++;
        const k = String(px);
        hist[k] = (hist[k] || 0) + 1;
        if (px < 11 && samples.length < 40) samples.push({ px, text: t.slice(0, 28), tag: el.tagName.toLowerCase(), cls: (el.className || '').toString().slice(0, 40) });
      }
      return { total, hist, samples };
    });
    out.push({ tab, ...r });
  }
  for (const r of out) {
    const small = Object.entries(r.hist).filter(([k]) => parseFloat(k) < 11).reduce((a, [, v]) => a + v, 0);
    console.log(`\n## ${r.tab}  total=${r.total}  <11px=${small} (${Math.round(small / (r.total || 1) * 100)}%)`);
    console.log('   ' + Object.entries(r.hist).sort((a, b) => parseFloat(a[0]) - parseFloat(b[0])).map(([k, v]) => k + ':' + v).join('  '));
    for (const s of r.samples.slice(0, 8)) console.log(`   ${s.px}px  <${s.tag}.${s.cls}> ${s.text}`);
  }
  await b.close(); srv.kill();
})().catch((e) => { console.error(e); srv.kill(); process.exit(1); });
