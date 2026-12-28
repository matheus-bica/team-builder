const test = require('node:test');
const assert = require('node:assert/strict');
const { teamStats } = require('../src/teams');

const p = (id, spec, cls) => ({ id, name: `N${id}`, realm: 'R', class: cls, spec });
const HOLY = p(1, 'Holy', 'Paladin'), ARCANE = p(2, 'Arcane', 'Mage'), ARCANE2 = p(3, 'Arcane', 'Mage'), SUB = p(4, 'Subtlety', 'Rogue'), RESTO = p(5, 'Restoration', 'Shaman'), SUB2 = p(6, 'Subtlety', 'Rogue'), SUB3 = p(7, 'Subtlety', 'Rogue');
const run = (level, timed, ...team) => ({ level, timed, spec: 'Guardian', team });

test('team statistics: counts each spec once per run, by role, with the highest timed key', () => {
  const s = teamStats([run(20, true, HOLY, ARCANE, ARCANE2, SUB), run(21, false, HOLY, ARCANE, SUB, ARCANE2), run(19, true, HOLY, ARCANE, SUB, ARCANE2), run(18, true, RESTO, ARCANE, SUB, SUB2),
    run(8, true, RESTO, SUB, SUB2, SUB3), { level: 20, timed: true, spec: 'Guardian' }, run(20, null, HOLY)], 'Druid', { from: 16 });
  assert.deepEqual([s.lowest, s.highest, s.total], [8, 21, { tried: 4, timed: 3, best: 20 }], 'low keys, runs without a team and unknown results are left out');
  assert.deepEqual(s.specs.HEALER, { list: [{ class: 'Paladin', spec: 'Holy', role: 'HEALER', tried: 3, timed: 2, best: 20 }], few: 1 });
  assert.deepEqual(s.specs.DAMAGER.list.map((x) => [x.spec, x.tried, x.timed]), [['Arcane', 4, 3], ['Subtlety', 4, 3]]);
  assert.deepEqual(s.comps.map((c) => [c.members.map((m) => m.spec).join(), c.tried]), [['Guardian,Holy,Arcane,Arcane,Subtlety', 3]], 'the order in the log does not matter');
  assert.deepEqual(s.pairs.map((x) => [x.members.map((m) => m.spec).join(), x.tried]), [['Arcane,Subtlety', 4], ['Arcane,Arcane', 3]]);
  assert.deepEqual(s.mates.map((m) => [m.name, m.tried]).sort(), [['N1', 3], ['N2', 4], ['N3', 3], ['N4', 4]]);
  const three = [run(8, true, HOLY), run(15, true, HOLY), run(20, false, HOLY)];
  assert.equal(teamStats(three, 'Druid').total.tried, 3, 'every level counts without a range');
  assert.deepEqual(teamStats(three, 'Druid', { from: 10, to: 15 }).total, { tried: 1, timed: 1, best: 15 }, 'both ends are included');
  assert.equal(teamStats(three, 'Druid', { from: 9, to: 14 }).total, null, 'nothing at these levels');
  assert.equal(teamStats([{ level: 20, timed: true }], 'Druid'), null);
});
