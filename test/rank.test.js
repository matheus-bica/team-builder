const test = require('node:test');
const assert = require('node:assert/strict');
const { rank, matches, openRoles } = require('../src/rank');

const player = (key, score, level, percent, extra = {}) => ({
  key, role: 'DAMAGER', class: 'DRUID', spec: 'Feral', score, rio: { status: 'ok', data: { score } }, wcl: { status: 'ok', data: { average: percent } }, logs: { status: 'ok', data: { list: percent == null ? [] : [{ dungeon: "Kings' Rest", level, percent }] } },
  history: [{ dungeon: "Kings' Rest", level, timed: true, percent }], ...extra,
});
const order = (players, context = { here: 'Kings Rest', target: 15 }) => {
  const ranks = rank(players, context);
  return players.map((p) => p.key).sort((a, b) => ranks.get(b).total - ranks.get(a).total).join('');
};

const MIXED = { score: 4, level: 2, parse: 1, main: 1, previous: 1 };

test('orders by parse alone, the score only breaks a tie, and the weights can change that', () => {
  const low = player('a', 3900, 15, 40), high = player('b', 2500, 15, 80);
  assert.equal(order([low, high]), 'ba');
  assert.equal(order([player('a', 3000, 15, 60), player('b', 3600, 15, 60)]), 'ba', 'same parse');
  assert.equal(order([low, high], { here: 'Kings Rest', target: 15, weights: MIXED }), 'ab');
});

test('knows which roles a group still needs', () => {
  const team = (...roles) => openRoles(roles.map((role) => ({ role })));
  assert.deepEqual([team('TANK'), team('TANK', 'DAMAGER', 'DAMAGER', 'DAMAGER'), team(''), team('TANK', 'HEALER', 'DAMAGER')], [['HEALER', 'DAMAGER'], ['HEALER'], ['TANK', 'HEALER', 'DAMAGER'], ['DAMAGER']]);
});

test('a parse is worth more above your key and less below it', () => {
  const at = (level) => rank([player('a', 3000, level, 60)], { here: 'Kings Rest', target: 15 }).get('a').parse;
  assert.deepEqual([at(17), at(15), at(13)], [76, 60, 44]);
});

test('hidden logs rank below shown ones, and a failing site does not punish', () => {
  const ranks = rank([player('a', 3000, 15, 40), player('b', 3000, 15, null, { wcl: { status: 'hidden' } }), player('c', 3000, 15, null, { wcl: { status: 'error' } }), player('h', 2000, 10, 10, { role: 'HEALER' })], { here: 'Kings Rest', target: 15 });
  assert.deepEqual(['a', 'b', 'c'].map((k) => ranks.get(k).parse), [40, 0, 50]);
});

test('raids rank on parse first, then boss kills, and not on Mythic+ score', () => {
  const raider = (key, average, kills, extra = {}) => player(key, 3000, 15, 50, { raid: { status: 'ok', data: { average, bosses: kills.map((n) => ({ kills: n })) } }, ...extra });
  const raid = { raid: true };
  assert.equal(order([raider('a', 50, [2, 2]), raider('b', 80, [2, 2], { rio: { status: 'ok', data: { score: 100 } } })], raid), 'ba', 'parse beats score');
  assert.equal(order([raider('a', 60, [1, 1]), raider('b', 60, [1, 6])], raid), 'ba', 'killed more often');
  assert.equal(order([raider('a', 60, [1, 0]), raider('b', 60, [1, 1])], raid), 'ba', 'killed more bosses');
  assert.equal(order([raider('a', 50, [2, 2]), raider('b', 80, [1, 1])], raid), 'ba', 'a clearly better parse beats some more kills');
  const kills = (p) => rank([p], raid).get('x').level;
  assert.deepEqual([kills(raider('x', 1, [5, 9])), kills(raider('x', 1, [1, 0])), kills(raider('x', 1, [0, 0], { progress: { killed: 2, total: 2 } }))], [100, 25, 50]);
});

test('filters by role, class and spec, and never drops someone it knows too little about', () => {
  const p = player('a', 1, 1, 1);
  const pass = (roles, classes, who = p) => matches(who, { roles, classes });
  assert.deepEqual([pass([], []), pass(['HEALER'], []), pass(['DAMAGER'], ['DRUID Feral']), pass([], ['DRUID']), pass([], ['DRUID Balance', 'SHAMAN'])], [true, false, true, true, false]);
  assert.equal(pass(['HEALER'], ['SHAMAN'], { role: '', class: '', spec: '' }), true);
  assert.equal(pass([], ['DEMONHUNTER Havoc'], { role: '', class: 'DEMONHUNTER', spec: '', rio: { data: { spec: 'Vengeance' } } }), false);
});

test('last season and a strong main lift an alt, and the weights decide how much', () => {
  const alt = player('a', 2900, 15, 50, { main: 3900, mainPrevious: 3700 }), other = player('b', 3000, 15, 50);
  const context = { here: 'Kings Rest', target: 15, weights: MIXED };
  assert.equal(order([other, alt], context), 'ab');
  assert.equal(order([other, alt], { ...context, weights: { score: 4, level: 2, parse: 1, main: 0, previous: 0 } }), 'ba');
  assert.equal(rank([alt], { ...context, weights: { score: 0, level: 0, parse: 0, main: 0, previous: 0 } }).get('a').total < 1, true, 'everything off');
});

test('the order counts the log the row shows, or without a parse in their role there, their closest one in it', () => {
  const log = (spec, level, percent) => ({ dungeon: "Kings' Rest", spec, level, percent }), tank = log('Guardian', 18, 95), cat = log('Feral', 15, 60), low = log('Feral', 13, 99), late = { ...log('Feral', 17, 90), timed: false }, other = { ...log('Feral', 17, 100), dungeon: 'Murder Row' };
  const of = (role, best, ...list) => { const r = rank([player('a', 3000, 17, 95, { role, keys: [{ dungeon: 'Kings Rest', log: best }], logs: { status: 'ok', data: { list } } })], { here: 'Kings Rest', target: 17 }).get('a'); return [r.log?.level ?? null, r.counts?.level ?? null, r.parse]; };
  assert.deepEqual(of('TANK', tank, tank, cat), [18, 18, 100]);
  assert.deepEqual(of('DAMAGER', tank, tank, low, cat, other), [18, 15, 44], 'shown, but a tank parse says nothing about a DPS');
  assert.deepEqual(of('DAMAGER', null, low, cat), [null, 15, 44], 'no log of their best key');
  assert.deepEqual(of('DAMAGER', null, late, cat), [null, 15, 44], 'fallback skips a log over time');
  assert.deepEqual(of('DAMAGER', tank, tank), [18, null, 0]);
  assert.deepEqual(of('DAMAGER', log(null, 17, 50), cat), [17, 17, 50], 'an unknown spec counts');
  const over = player('o', 3000, 17, 90, { history: [{ dungeon: "Kings' Rest", level: 17, timed: false, percent: 90 }] });
  assert.equal(rank([over], { here: 'Kings Rest', target: 17 }).get('o').level, 0, 'only a key over time');
});

test('the score of the game goes before the older one of Raider.IO', () => {
  const fresh = { ...player('a', 3000, 15, 50), score: 3200 }, listed = { ...player('b', 3100, 15, 50), score: 0 };
  const ranks = rank([fresh, listed], { here: null, target: 15, weights: { parse: 0, level: 0, score: 4, main: 0, previous: 0 } });
  assert.deepEqual([ranks.get('a').score, ranks.get('b').score], [100, 90]);
});
