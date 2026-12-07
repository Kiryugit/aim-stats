/* core.js 纯函数回归测试
 * 跑法：node --test test/
 * 只测"改坏了会静默出错"的部分——数字格式、评分公式、空数据兜底。
 * 视觉和交互不在这里管，那些靠浏览器实测。
 */
const test = require('node:test');
const assert = require('node:assert');
const C = require('../js/core.js');

test('fmtInt：千分位，空值显示破折号', () => {
  assert.strictEqual(C.fmtInt(3904), '3,904');
  assert.strictEqual(C.fmtInt(0), '0');
  assert.strictEqual(C.fmtInt(null), '—');
  assert.strictEqual(C.fmtInt(undefined), '—');
});

test('fmtNum：按数值大小自动选精度', () => {
  assert.strictEqual(C.fmtNum(0.721), '0.721');   // <1 保留 3 位有效数字
  assert.strictEqual(C.fmtNum(5.96), '5.96');     // <10 两位小数
  assert.strictEqual(C.fmtNum(12.345), '12.3');   // <100 一位小数
  assert.strictEqual(C.fmtNum(3904), '3,904');    // 整数千分位
  assert.strictEqual(C.fmtNum(0), '0');
  assert.strictEqual(C.fmtNum(NaN), '—');
  assert.strictEqual(C.fmtNum(12.345, 2), '12.35'); // 指定小数位时不用自动策略
});

test('fmtPct：小百分比自动多给位数', () => {
  assert.strictEqual(C.fmtPct(0.038), '0.038%');
  assert.strictEqual(C.fmtPct(0.72), '0.72%');
  assert.strictEqual(C.fmtPct(2.4), '2.4%');
  assert.strictEqual(C.fmtPct(26), '26%');
  assert.strictEqual(C.fmtPct(null), '—');
});

test('fmtSigned：正负号用 U+2212 而不是连字符', () => {
  assert.strictEqual(C.fmtSigned(0.0759), '+0.0759');
  assert.strictEqual(C.fmtSigned(-3), '−3.00');   // 走 fmtNum 的 <10 两位小数规则
  assert.strictEqual(C.fmtSigned(-3904), '−3,904');
  assert.strictEqual(C.fmtSigned(0), '0');
  assert.strictEqual(C.fmtSigned(null), '—');
});

test('fmtDate / timeAgo：坏数据不抛错', () => {
  assert.strictEqual(C.fmtDate(null), '—');
  assert.strictEqual(C.fmtDate('not-a-date'), 'not-a-date');
  assert.match(C.fmtDate('2026-12-06T02:00:00Z'), /^2026\.12\.0[67]$/); // 时区可能跨日
  assert.strictEqual(C.timeAgo(null), '—');
  assert.strictEqual(C.timeAgo('nope'), '—');
});

test('topPct：名次或人数缺失时返回 null，不做除零', () => {
  assert.strictEqual(C.topPct(1, 100), 1);
  assert.strictEqual(C.topPct(0, 100), null);
  assert.strictEqual(C.topPct(5, 0), null);
});

test('computeSkill：按积分降序、权重逐项衰减', () => {
  const rows = [
    { leaderboardId: 'a', name: 'A', careerPoints: 5 },
    { leaderboardId: 'b', name: 'B', careerPoints: 10 }
  ];
  const out = C.computeSkill(rows);
  // 排序后 B(10) 权重 1，A(5) 权重 DECAY
  const expect = 10 * 100 + 5 * 100 * C.DECAY;
  assert.ok(Math.abs(out.total - expect) < 1e-9, `total=${out.total} 应等于 ${expect}`);
  assert.strictEqual(out.detail[0].leaderboardId, 'b');
  assert.strictEqual(out.detail[0].weight, 1);
  assert.ok(Math.abs(out.detail[1].weight - C.DECAY) < 1e-12);
});

test('computeSkill：空数组返回 0，不 NaN', () => {
  const out = C.computeSkill([]);
  assert.strictEqual(out.total, 0);
  assert.deepStrictEqual(out.detail, []);
});

test('simulate：只吃 careerPoints > 0 的修改项', () => {
  const meta = null;
  const results = { rows: [{ leaderboardId: 'a', name: 'A', careerPoints: 4, skills: [], actions: [] }] };
  const out = C.simulate(results, [{ leaderboardId: 'a', careerPoints: 0 }], meta);
  assert.strictEqual(out.career.value, 4); // 0 分修改被忽略，原值保留
  const out2 = C.simulate(results, [{ leaderboardId: 'a', careerPoints: 9 }], meta);
  assert.strictEqual(out2.career.value, 9); // 正分替换生效
});

test('scenarioTrend：只吃带 perScenario 的快照，按时间排', () => {
  const hist = [
    { t: '2026-12-06T02:00:00Z', day: '2026-12-06', perScenario: { A: 110, B: 50 } },
    { t: '2026-12-04T02:00:00Z', day: '2026-12-04', perScenario: { A: 100 } }, // 没有 B → 该点是 null
    { t: '2026-12-02T02:00:00Z', day: '2026-12-02' } // 老记录，忽略
  ];
  const tr = C.scenarioTrend(hist);
  assert.strictEqual(tr.count, 2);
  assert.deepStrictEqual(tr.days, ['2026-12-04', '2026-12-06']);
  const a = tr.rows.find((r) => r.name === 'A');
  assert.strictEqual(a.last, 110);
  assert.strictEqual(a.first, 100);
  assert.strictEqual(a.best, 110);
  assert.strictEqual(a.points, 2);
  const b = tr.rows.find((r) => r.name === 'B');
  assert.deepStrictEqual(b.series, [null, 50]); // 缺的那天留空，不补 0
});

test('scenarioTrend：平台期要满足「≥3 个点 + 波动 <1% + 没破最好」', () => {
  const mk = (vals) => vals.map((v, i) => ({
    t: `2026-12-0${i + 1}T00:00:00Z`, day: `2026-12-0${i + 1}`, perScenario: { S: v }
  }));
  assert.strictEqual(C.scenarioTrend(mk([100, 100.2, 100.4])).flatCount, 1); // 稳定 → 平台期
  assert.strictEqual(C.scenarioTrend(mk([100, 100.2])).flatCount, 0);       // 点太少不算
  assert.strictEqual(C.scenarioTrend(mk([100, 100, 120])).flatCount, 0);    // 破了最好不算
  assert.strictEqual(C.scenarioTrend(mk([100, 130, 130])).flatCount, 0);    // 最好仍是 130
});

test('dailyPlan：短板领域 + 平台期优先，缺数据不崩', () => {
  const rows = [
    { name: 'A', score: 100, topPercent: 5, skills: ['static_clicking'] },
    { name: 'B', score: 100, topPercent: 5, skills: ['movement'] },
    { name: 'C', score: 100, topPercent: 0.2, skills: ['static_clicking'] }
  ];
  const kinds = [
    { id: 'static_clicking', rank: 900, population: 1000 }, // 弱
    { id: 'movement', rank: 100, population: 1000 }         // 强
  ];
  const plan = C.dailyPlan(rows, kinds, { rows: [] });
  assert.deepStrictEqual(plan.weakKinds.map((k) => k.id), ['static_clicking', 'movement']);
  assert.strictEqual(plan.items[0].name, 'A'); // 短板命中 + 名次空间大
  assert.match(plan.items[0].reason, /^短板 · /);
  assert.strictEqual(plan.items.length, 3);
  assert.deepStrictEqual(C.dailyPlan([], kinds, { rows: [] }), { weakKinds: [], items: [] });
});

test('dailyPlan：快照模式没有 score 也能出清单，只是不给目标分', () => {
  const rows = [{ name: 'A', score: null, topPercent: 12, skills: ['static_clicking'] }];
  const kinds = [{ id: 'static_clicking', rank: 900, population: 1000, cn: '静态点击' }];
  const plan = C.dailyPlan(rows, kinds, { rows: [] });
  assert.strictEqual(plan.items.length, 1);
  assert.strictEqual(plan.items[0].score, null);
  assert.strictEqual(plan.items[0].target, null);
  assert.strictEqual(plan.items[0].reason, '短板 · 静态点击'); // 用调用方传进来的中文名
});

test('resultsStats.gini：均摊=0、完全集中=(n-1)/n，且落在 [0,1]', () => {
  const mk = (pts) => ({ rows: pts.map((p, i) => ({ leaderboardId: 's' + i, name: 'S' + i, careerPoints: p, skills: [], actions: [], position: i + 1 })) });
  const uniform = C.resultsStats(mk([25, 25, 25, 25]));
  assert.ok(Math.abs(uniform.gini) < 1e-9, `uniform gini=${uniform.gini}`);
  const concentrated = C.resultsStats(mk([0, 0, 0, 100]));
  assert.ok(Math.abs(concentrated.gini - 0.75) < 1e-9, `concentrated gini=${concentrated.gini}`);
  const empty = C.resultsStats({ rows: [] });
  assert.strictEqual(empty.gini, 0);
});