const test = require('node:test');
const assert = require('node:assert/strict');
const { bestRun, logOf, mergeRuns } = require('../src/record');
const { indexRuns, playedWith } = require('../src/together');

const at = (minute) => minute * 60_000;
const run = (level, start, extra) => ({ dungeon: "Kings' Rest", level, start, timed: true, spec: 'Feral', ...extra });

test('finds keys done together on any of your characters, and nothing else', () => {
  const mine = indexRuns([
    { name: 'Main', runs: [run(15, at(100), { id: 1, url: 'rio/1' }), run(16, at(300), { log: 'wcl/a', timed: false }), run(17, at(500), { id: 3 })] },
    { name: 'Alt', runs: [run(12, at(900), { log: 'wcl/b' })] },
  ]);
  const theirs = [
    run(12, at(900) + 5000, { log: 'wcl/other-uploader' }), // same run, logged by someone else
    run(17, at(500) + 5000, { id: 4 }),                     // another group that started at the same moment
    run(16, at(300), { log: 'wcl/a', timed: null }),
    run(15, at(100), { id: 1, url: 'rio/1' }),
    run(15, at(700), {}),                                   // same level, another day
  ];
  assert.deepEqual(playedWith(theirs, mine).map((r) => [r.level, r.as, r.timed, r.url]), [[12, 'Alt', true, 'wcl/other-uploader'], [16, 'Main', false, 'wcl/a'], [15, 'Main', true, 'rio/1']]);
});

test('a merged run keeps its Raider.IO number and its log', () => {
  const [merged] = mergeRuns([run(15, at(1), { id: 7, url: 'rio/7' })], [run(15, at(2), { log: 'wcl/c', percent: 60 })]);
  assert.deepEqual([merged.id, merged.log, merged.percent], [7, 'wcl/c', 60]);
});

test('the best key in a dungeon comes from whoever knows the best one, with upgrades from the time', () => {
  const limit = 1_800_000, game = (level, timed = true) => ({ level, timed }), site = (level, ms) => ({ level, timed: ms <= limit, ms, limit }), logged = (level, ms) => ({ level, timed: null, ms });
  const best = (...runs) => { const r = bestRun(runs, limit); return r && [r.level, r.timed, r.upgrades, r.ms]; };
  assert.deepEqual(best(game(15), site(15, 1_400_000), undefined), [15, true, 2, 1_400_000], 'the same key, with its time');
  assert.deepEqual(best(site(15, 1_400_000), logged(17, 1_080_000)), [17, true, 3, 1_080_000], 'a log can be newer');
  assert.deepEqual(best(game(18), site(15, 1_400_000)), [18, true, undefined, null], 'only the game knows it yet');
  assert.deepEqual(best(site(16, 1_900_000), site(15, 1_700_000)), [15, true, 1, 1_700_000], 'one lower in time goes before one over time');
  assert.deepEqual(best(site(18, 1_900_000), site(15, 1_700_000)), [15, true, 1, 1_700_000], 'over time never counts');
  assert.equal(best(site(18, 1_900_000), game(20, false)), null, 'only runs over time');
  assert.equal(bestRun([null, undefined], limit), null);
  assert.deepEqual(bestRun([logged(12, 1_000_000)], null), { level: 12, timed: true, upgrades: undefined, ms: null, limit: null, spec: null, score: null }, 'no timer known');
});

test('the parse of a dungeon is the highest timed one at their best timed level, in the same role', () => {
  const log = (level, percent, spec = 'Feral', timed = true, date = 1) => ({ level, percent, spec, timed, date }), key = { level: 17, spec: 'Feral' };
  const of = (...logs) => logOf(key, logs)?.percent;
  assert.equal(of(log(17, 90), log(17, 50, 'Feral', true, 1e12 + 1000), log(12, 99)), 90, 'highest parse at that level');
  assert.equal(of(log(17, 40), log(17, 90), log(17, 95, 'Guardian')), 90, 'a tank log at the same level is ignored for DPS');
  assert.equal(of(log(17, 40, 'Feral'), log(17, 85, 'Balance')), 85, 'another DPS spec at that level counts');
  assert.equal(of(log(17, 40), log(17, 95, 'Feral', false)), 40, 'a log over time with a higher parse is ignored');
  assert.equal(of(log(17, null), log(17, 40)), 40, 'a log without a percent goes last');
  assert.deepEqual(logOf(key, [log(17, null)]), log(17, null), 'a log without a percent is returned when alone');
  assert.equal(of(log(16, 99), log(17, 95, 'Guardian')), undefined, 'no log of that key');
  assert.equal(logOf(null, [log(17, 90)]), null);
});

test('highest timed key and highest timed parse at that level', () => {
  const limit = 1_800_000;
  const pick = (...entries) => {
    const runs = entries.map(([level, timed, percent, date]) => ({ level, timed, percent, spec: 'Feral', ms: timed ? 1_600_000 - date * 1000 : 1_900_000, date }));
    const best = bestRun(runs, limit);
    return [best?.level ?? null, logOf(best, runs)?.percent ?? null];
  };
  assert.deepEqual(pick([20, true, 66, 1], [20, true, 29, 2]), [20, 66]);
  assert.deepEqual(pick([20, true, 22, 1], [20, true, 60, 2]), [20, 60]);
  assert.deepEqual(pick([20, true, 22, 1], [20, false, 60, 2]), [20, 22]);
  assert.deepEqual(pick([20, false, 60, 1], [18, true, 40, 2]), [18, 40]);
});

test('of two equal keys the one with the build they applied with is the best', () => {
  const run = (spec, ms, level = 17) => ({ level, timed: true, spec, ms }), best = (...runs) => bestRun(runs, 1_800_000, { role: 'DAMAGER', spec: 'Balance' }).spec;
  assert.deepEqual([best(run('Guardian', 1), run('Feral', 2), run('Balance', 3)), best(run('Guardian', 1), run('Feral', 2)), best(run('Guardian', 1, 18), run('Balance', 1))], ['Balance', 'Feral', 'Guardian']);
});
