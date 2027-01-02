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
