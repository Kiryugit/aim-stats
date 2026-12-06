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