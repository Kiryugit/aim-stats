/* bench.js 纯函数回归：玩家对比 compareTrees
 * 跑法：node --test test/bench.test.js
 */
const test = require('node:test');
const assert = require('node:assert');
const B = require('../js/bench.js');

const RANKS = ['No Rank', 'Iron', 'Bronze', 'Silver', 'Gold', 'Platinum', 'Diamond', 'Ascendant', 'Immortal', 'Radiant'];
const DIFF = { id: 2336, name: 'Medium', rankColors: {} };
const MAXES = [50, 80, 100];

function makeTree(scores) {
  const scenarios = scores.map((raw, i) => {
    const score = raw == null ? 0 : raw;
    return {
      name: 'Scenario ' + i,
      score,
      maxes: MAXES,
      played: score > 0,
      tier: B.tierOf(score, MAXES, RANKS, DIFF),
      catName: 'Cat',
      subName: 'Sub'
    };
  });
  return {
    rankNames: RANKS,
    scenarios,
    overall: { idx: 5, name: 'Platinum', color: '#5bf2dc', score: 1234.5 },
    stats: { total: scenarios.length, played: scenarios.filter((s) => s.played).length, avgTierPct: 0.5 }
  };
}

test('compareTrees：比档位再比分数，区分领先/打平/未打', () => {
  const mine = makeTree([60, 0, 90, 30, 0]);
  const other = makeTree([90, 70, 90, 30, 0]);
  const c = B.compareTrees(mine, other);
  assert.ok(c);
  assert.strictEqual(c.rows.length, 5);
  assert.deepStrictEqual(c.rows.map((r) => r.outcome), ['otherLead', 'mineTodo', 'tie', 'tie', 'none']);
  assert.strictEqual(c.rows[0].tierDiff, 1);
  assert.strictEqual(c.rows[0].scoreDiff, 30);
  assert.strictEqual(c.summary.otherLead, 1);
  assert.strictEqual(c.summary.mineLead, 0);
  assert.strictEqual(c.summary.tie, 2);
  assert.strictEqual(c.summary.mineUnplayed, 1);
  assert.strictEqual(c.summary.otherUnplayed, 0);
  assert.strictEqual(c.summary.bothUnplayed, 1);
  assert.strictEqual(c.summary.mine.played, 3);
  assert.strictEqual(c.summary.other.played, 4);
});

test('compareTrees：同档时按分数判定领先', () => {
  const mine = makeTree([60, 0, 0]);
  const other = makeTree([55, 0, 0]);
  const c = B.compareTrees(mine, other);
  assert.strictEqual(c.rows[0].tierDiff, 0);
  assert.strictEqual(c.rows[0].outcome, 'mineLead');
  assert.strictEqual(c.summary.mineLead, 1);
});

test('compareTrees：对方未打 / 我未打分别归类，不伪造分数', () => {
  const mine = makeTree([60, 0, 60]);
  const other = makeTree([0, 70, 60]);
  const c = B.compareTrees(mine, other);
  assert.strictEqual(c.rows[0].outcome, 'otherTodo');
  assert.strictEqual(c.rows[1].outcome, 'mineTodo');
  assert.strictEqual(c.rows[0].mine.score, 60);
  assert.strictEqual(c.rows[0].other.score, null);
  assert.strictEqual(c.rows[1].other.score, 70);
  assert.strictEqual(c.rows[1].mine.score, null);
  assert.strictEqual(c.summary.otherUnplayed, 1);
  assert.strictEqual(c.summary.mineUnplayed, 1);
});

test('compareTrees：场景集合不一致时并集对齐、缺的场景算未打', () => {
  const mine = makeTree([60, 0]);
  const other = makeTree([60, 70]);
  other.scenarios[1].name = 'Only Other';
  const c = B.compareTrees(mine, other);
  assert.strictEqual(c.rows.length, 3);
  const only = c.rows.find((r) => r.name === 'Only Other');
  assert.ok(only);
  assert.strictEqual(only.outcome, 'mineTodo');
  assert.strictEqual(only.mine.played, false);
  assert.strictEqual(only.other.played, true);
  assert.strictEqual(only.tiers, 3);
  assert.strictEqual(only.first, 50);
  assert.strictEqual(only.top, 100);
});

/* ------------------------------------------------------------ 七项能力对比 */
function kinds(obj) {
  return Object.keys(obj).map((name) => ({ name, topPercent: obj[name] }));
}
test('compareDimensions：固定 7 轴、顺序与中英文名固定，忽略 Clicking 等汇总项', () => {
  const r = B.compareDimensions([], []);
  assert.strictEqual(r.axes.length, 7);
  assert.deepStrictEqual(r.axes.map((a) => a.key), [
    'Static clicking', 'Dynamic clicking', 'Precise tracking', 'Reactive tracking', 'Speed switching', 'Evasive switching', 'Movement'
  ]);
  assert.deepStrictEqual(r.axes.map((a) => a.cn), ['静态点击', '动态点击', '精准追踪', '反应追踪', '速度转火', '精确转火', '移动']);
  assert.strictEqual(r.axes[5].en, 'Precise switching');
  const x = B.compareDimensions(kinds({ Clicking: 0.1, Tracking: 0.2, Switching: 0.3, 'Static clicking': 1 }), []);
  assert.strictEqual(x.axes[0].mine.played, true);
  assert.strictEqual(x.axes.filter((a) => a.mine.played).length, 1, '汇总项不能算进七项能力');
});

test('compareDimensions：Top% 对数刻度（100→0 圆心，0.1→1 外圈）与 clamp', () => {
  const r = B.compareDimensions(kinds({
    'Static clicking': 100, 'Dynamic clicking': 10, 'Precise tracking': 1, 'Reactive tracking': 0.1,
    'Speed switching': 0.01, 'Evasive switching': 0.5, Movement: 3.1
  }), []);
  const near = (a, b) => Math.abs(a - b) < 1e-9;
  assert.ok(near(r.axes[0].mine.r, 0));
  assert.ok(near(r.axes[1].mine.r, 1 / 3));
  assert.ok(near(r.axes[2].mine.r, 2 / 3));
  assert.ok(near(r.axes[3].mine.r, 1));
  assert.ok(near(r.axes[4].mine.r, 1), '好于 0.1% clamp 到外圈');
  assert.strictEqual(r.axes.every((a) => a.other.played === false), true);
});

test('compareDimensions：只有双方都有数据才判领先，未涉及不伪造', () => {
  const mine = kinds({ 'Static clicking': 0.13, 'Dynamic clicking': 0.51, 'Precise tracking': 1, 'Reactive tracking': 0.2, 'Speed switching': 0.4, 'Evasive switching': 2.1 });
  const other = kinds({ 'Static clicking': 0.50, 'Dynamic clicking': 0.51, 'Precise tracking': 0.5, 'Reactive tracking': 0.2, 'Speed switching': 0.3, 'Evasive switching': 1.0, Movement: 0.5 });
  const r = B.compareDimensions(mine, other);
  const by = (k) => r.axes.find((a) => a.key === k);
  assert.strictEqual(by('Static clicking').outcome, 'mineLead');
  assert.strictEqual(by('Dynamic clicking').outcome, 'tie');
  assert.strictEqual(by('Dynamic clicking').diff, 0);
  assert.strictEqual(by('Precise tracking').outcome, 'otherLead');
  assert.strictEqual(by('Reactive tracking').outcome, 'tie');
  assert.strictEqual(by('Speed switching').outcome, 'otherLead');
  assert.strictEqual(by('Evasive switching').outcome, 'otherLead');
  assert.strictEqual(by('Movement').outcome, 'missing');
  assert.strictEqual(by('Movement').mine.played, false);
  assert.strictEqual(by('Movement').other.played, true);
  assert.strictEqual(by('Movement').mine.r, 0);
  assert.strictEqual(by('Movement').diff, null);
  assert.deepStrictEqual(r.summary, { total: 7, mineLead: 1, otherLead: 3, tie: 2, missing: 1 });
});
