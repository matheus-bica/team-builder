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
  assert.deepEqual(best(site(18, 1_900_000), site(15, 1_700_000)), [18, false, 0, 1_900_000]);
  assert.equal(bestRun([null, undefined], limit), null);
  assert.deepEqual(bestRun([logged(12, 1_000_000)], null), { level: 12, timed: true, upgrades: undefined, ms: null, limit: null, spec: null, start: null, score: null }, 'no timer known');
});

test('the parse of a dungeon is the one of their best finished key, never of a lower one', () => {
  const at = 1e12, log = (level, percent, spec = 'Feral', date = 1) => ({ level, percent, spec, date }), key = { level: 17, spec: 'Feral', start: at };
  const of = (...logs) => logOf(key, logs)?.percent;
  assert.equal(of(log(17, 90), log(17, 50, 'Feral', at + 1000), log(12, 99)), 50, 'the log of that very run');
  assert.equal(of(log(17, 40), log(17, 90), log(17, 95, 'Guardian')), 90, 'another one at that level, with the same spec');
  assert.equal(of(log(16, 99), log(17, 95, 'Guardian')), undefined, 'no log of that key');
  assert.equal(logOf(null, [log(17, 90)]), null);
});

test('of two equal keys the one with the build they applied with is the best', () => {
  const run = (spec, ms, level = 17) => ({ level, timed: true, spec, ms }), best = (...runs) => bestRun(runs, 1_800_000, { role: 'DAMAGER', spec: 'Balance' }).spec;
  assert.deepEqual([best(run('Guardian', 1), run('Feral', 2), run('Balance', 3)), best(run('Guardian', 1), run('Feral', 2)), best(run('Guardian', 1, 18), run('Balance', 1))], ['Balance', 'Feral', 'Guardian']);
});
