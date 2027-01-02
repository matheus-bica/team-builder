const test = require('node:test');
const assert = require('node:assert/strict');
const { createLookup, DIFFICULTIES, findDungeon, guessSlug, useDungeon } = require('../src/lookup');
const { keyRecord, mergeRuns } = require('../src/record');

const player = { key: "bob-mal'ganis", name: 'Bob', realm: "Mal'Ganis", role: 'HEALER' };
const reply = (body, status = 200, headers = {}) => new Response(JSON.stringify(body), { status, headers });
const profile = {
  realm: "Mal'Ganis", profile_url: 'https://raiderio.com/characters/us/malganis/Bob', active_spec_name: 'Holy', active_spec_role: 'HEALING',
  mythic_plus_scores_by_season: [{ scores: { all: 3000 }, segments: { all: { color: '#fff' } } }],
  mythic_plus_best_runs: [{ dungeon: 'Murder Row', mythic_level: 18, num_keystone_upgrades: 0 }], mythic_plus_recent_runs: [],
};
const setup = (answer, clock = { t: 0 }) => {
  const calls = [];
  const fetch = async (url, options) => { calls.push({ url: String(url), options }); return answer(String(url), options, calls.length); };
  return { calls, clock, lookup: createLookup({ fetch, now: () => clock.t, credentials: () => ({ id: 'i', secret: 's' }) }) };
};

test('matches dungeons and realm names across sites', () => {
  assert.equal(findDungeon('Murder Row (Mythic Keystone)', ["King's Rest", 'Murder Row']), 'Murder Row');
  assert.equal(findDungeon('Anything', ['Murder Row']), null);
  assert.deepEqual(['Area52', "Mal'Ganis", 'BleedingHollow'].map(guessSlug), ['area-52', 'malganis', 'bleeding-hollow']);
});

test('Raider.IO: caches answers, tells unknown players from outages, never caches outages', async () => {
  let mode = 'down';
  const { lookup, calls } = setup(() => ({
    down: () => reply({}, 503), missing: () => reply({ message: 'Could not find requested character' }, 400), ok: () => reply(profile),
  })[mode]());
  await assert.rejects(lookup.profile(player, 'us'), /having problems/);
  mode = 'ok';
  const found = await lookup.profile(player, 'us');
  assert.deepEqual([found.slug, found.score, found.role, found.best[0].timed], ['malganis', 3000, 'HEALER', false]);
  await lookup.profile(player, 'us');
  assert.equal(calls.length, 2);
  mode = 'missing';
  assert.equal(await lookup.profile({ ...player, key: 'x-y' }, 'us'), null);
});

test('stops asking after a 429 until the wait is over', async () => {
  const { lookup, calls, clock } = setup((_u, _o, n) => (n === 1 ? reply({}, 429, { 'retry-after': '120' }) : reply(profile)));
  await assert.rejects(lookup.profile(player, 'us'), /limit reached/);
  await assert.rejects(lookup.profile(player, 'us'), /back in 2 min/);
  assert.equal(calls.length, 1);
  clock.t = 121_000;
  assert.equal((await lookup.profile(player, 'us')).score, 3000);
});

const wcl = (character) => (url, options) => {
  if (url.endsWith('/oauth/token')) return reply({ access_token: 'T', expires_in: 3600 });
  const { query } = JSON.parse(options.body);
  if (query.includes('worldData')) return reply({ data: { worldData: { zones: [{ id: 1, name: 'Mythic+ Season 1', frozen: true }, { id: 2, name: 'Mythic+ Season 2', frozen: false, partitions: null, encounters: [{ id: 7, name: 'Murder Row' }, { id: 8, name: 'Kings’ Rest' }] }, { id: 9, name: 'Season 2 raids', frozen: false, encounters: [{ id: 1, name: "Ula'tek" }] }] } } });
  return reply({ data: { rateLimitData: { limitPerHour: 100, pointsSpentThisHour: 1, pointsResetIn: 9 }, characterData: { character } } });
};

test('Warcraft Logs: healer parses, log links, unranked and hidden players', async () => {
  const { lookup, calls } = setup(wcl({
    e8: { ranks: [{ bracketData: 12, medal: 'none', rankPercent: 0, startTime: 4 }] },
    e7: { ranks: [{ spec: 'BeastMastery', medal: 'gold', bracketData: 18, rankPercent: 87.9, startTime: 5, amount: 1500.5, report: { code: 'abc', fightID: 3 } }] },
  }));
  assert.deepEqual(await lookup.parses(player, 'us', 'malganis'), { average: 87, list: [{ dungeon: 'Murder Row', percent: 87 }] });
  const { list: [log], runs: [logged, late] } = await lookup.logs(player, 'us', 'malganis');
  assert.equal(log.amount, 1500.5, 'the parse brings its hps or dps');
  assert.deepEqual([log.level, log.percent, log.url], [18, 87, 'https://www.warcraftlogs.com/reports/abc#fight=3']);
  assert.deepEqual([logged.spec, logged.timed, late.timed], ['Beast Mastery', true, false]);
  const body = JSON.parse(calls[2].options.body);
  assert.match(body.query, /metric: hps/);
  await lookup.parses({ ...player, role: 'TANK' }, 'us', 'malganis');
  assert.match(JSON.parse(calls.at(-1).options.body).query, /metric: dps/);
  assert.deepEqual([body.variables.partition, body.variables.region], [1, 'US']);
  assert.equal(await setup(wcl(null)).lookup.parses(player, 'us'), null);
  assert.deepEqual(await setup(wcl({ hidden: true, zoneRankings: null })).lookup.parses(player, 'us'), { hidden: true });
  assert.deepEqual(await setup(wcl({ hidden: true, zoneRankings: null })).lookup.logs(player, 'us'), { hidden: true });
});

test('the best parse is one in the role they applied for, when there is one, and runs over time do not count', async () => {
  const ranks = (...list) => ({ ranks: list.map(([spec, rankPercent, medal]) => ({ spec, rankPercent, medal, bracketData: 16 })) });
  const dps = { ...player, role: 'DAMAGER' };
  const { lookup } = setup(wcl({ e7: ranks(['Guardian', 95], ['Feral', 99, 'none'], ['Feral', 60]), e8: ranks(['Guardian', 98, 'none'], ['Guardian', 90]) }));
  assert.deepEqual((await lookup.parses(dps, 'us', 'malganis')).list.map((d) => d.percent), [60, 90]);
  assert.equal(await setup(wcl({ e7: ranks(['Feral', 80, 'none']), e8: ranks(['Guardian', 90, 'none']) })).lookup.parses(dps, 'us', 'malganis'), null);
});

test('Warcraft Logs: a wrong key says so', async () => {
  await assert.rejects(setup(() => reply({}, 401)).lookup.parses(player, 'us'), /rejected the API key/);
});

test('raid parses: every boss is listed, in raid order, at the listed difficulty', async () => {
  const raid = { slug: 'abyss', bosses: ['Sszorak', "Ula'tek"] };
  const { lookup, calls } = setup(wcl({ hidden: false, zoneRankings: { rankings: [{ encounter: { name: 'Ula’tek' }, rankPercent: 71.5, medianPercent: 40, totalKills: 6 }, { encounter: { name: 'Sszorak' }, rankPercent: null, totalKills: 0 }] } }));
  const found = await lookup.raidParses(player, 'us', 'malganis', raid, DIFFICULTIES[15]);
  assert.deepEqual(found, { average: 71, bosses: [{ name: 'Sszorak', percent: null, median: null, kills: 0 }, { name: "Ula'tek", percent: 71, median: 40, kills: 6 }] });
  const { variables } = JSON.parse(calls.at(-1).options.body);
  assert.deepEqual([variables.zone, variables.difficulty], [9, 4]);
});

test('key record: per spec at the top level, without counting one run twice', () => {
  const run = (spec, level, timed, start, dungeon = "Kings' Rest") => ({ dungeon, spec, level, timed, start });
  const hour = 3_600_000;
  const history = mergeRuns(
    [run('Guardian', 17, true, 0), run('Guardian', 17, false, hour), run('Guardian', 15, false, 2 * hour), run('Feral', 12, true, 3 * hour)],
    [{ ...run('Guardian', 17, true, 60_000, 'Kings Rest'), percent: 88 }, run('Guardian', 17, true, 9 * hour, 'Kings Rest'), run('Feral', 12, null, 10 * hour)]);
  assert.deepEqual(history.map((r) => r.start / 60_000), [600, 540, 180, 120, 60, 0], 'newest first, the shared run once');
  assert.equal(history.at(-1).percent, 88, 'the shared run keeps its parse');
  const record = keyRecord(history);
  assert.deepEqual(record.map((r) => [r.spec, r.level, r.timed, r.tried]), [['Guardian', 17, 2, 3], ['Feral', 12, 1, 1]]);
});

test('points: answers survive a restart, fresh logs are not renewed', async () => {
  const answer = wcl({ hidden: false, e7: { ranks: [{ bracketData: 15, rankPercent: 50, startTime: 1, report: { code: 'x', fightID: 1 } }] } });
  const { lookup, calls, clock } = setup(answer);
  const parses = await lookup.parses(player, 'us');
  const before = calls.length;
  lookup.refresh();
  await lookup.parses(player, 'us');
  assert.equal(calls.length, before, 'less than 20 minutes old');
  lookup.refresh('someone-else', 0);
  await lookup.parses(player, 'us');
  assert.equal(calls.length, before, 'refreshing one player leaves the others');
  lookup.refresh(player.key, 0);
  await lookup.parses(player, 'us');
  assert.equal(calls.length, before + 1, 'asked for by name');

  const saved = JSON.parse(JSON.stringify(lookup.answers()));
  const restart = (t) => { const asked = []; return { asked, lookup: createLookup({ fetch: async (url, o) => { asked.push(url); return answer(String(url), o); }, now: () => t, credentials: () => ({}), saved }) }; };
  const soon = restart(60_000);
  assert.deepEqual(await soon.lookup.parses(player, 'us'), parses);
  assert.equal(soon.asked.length, 0);
  const later = restart(21 * 60_000);
  await later.lookup.parses(player, 'us');
  assert.ok(later.asked.length > 0, 'after 20 minutes they are asked again');

  clock.t = 19 * 60_000;
  lookup.refresh();
  await lookup.parses(player, 'us');
  assert.equal(calls.length, before + 1, 'still kept after 19 minutes');
  clock.t = 21 * 60_000;
  lookup.refresh();
  await lookup.parses(player, 'us');
  assert.equal(calls.length, before + 2);
});

test('at the limit the error says when the points are back', async () => {
  const { lookup, clock } = setup((url, o) => (url.endsWith('/token') ? wcl(null)(url, o) : reply({}, 429, { 'retry-after': '1500' })));
  await assert.rejects(lookup.parses(player, 'us'), (e) => e.until === 1_500_000 && /back in 25 min/.test(e.message));
  assert.equal(lookup.logsBack(), 25);
  clock.t = 1_500_001;
  assert.equal(lookup.logsBack(), 0);
});

test('points: the list asks only the listed dungeon, unfolding another asks only that one', async () => {
  const { lookup, calls } = setup(wcl({ hidden: false, e7: { ranks: [{ bracketData: 15, rankPercent: 50.9, startTime: 1, report: { code: 'x', fightID: 1 } }] }, e8: { ranks: [{ bracketData: 16, rankPercent: 91, startTime: 2, report: { code: 'y', fightID: 2 } }] } }));
  const asked = () => [...JSON.parse(calls.at(-1).options.body).query.matchAll(/encounterID: (\d+)/g)].map((m) => m[1]);
  assert.deepEqual(await lookup.parses(player, 'us', 'malganis', 'Murder Row'), { average: 50, list: [{ dungeon: 'Murder Row', percent: 50 }] });
  assert.deepEqual(asked(), ['7']);
  const before = calls.length, one = await lookup.logs(player, 'us', 'malganis', 'Murder Row');
  assert.deepEqual([one.all, one.list.map((l) => l.level), calls.length], [false, [15], before], 'the logs are in the same answer');
  assert.deepEqual(one.dungeons, ['Murder Row']);
  const both = await lookup.logs(player, 'us', 'malganis', ['Murder Row', "Kings' Rest"]);
  assert.deepEqual([both.list.map((l) => l.level), asked()], [[15, 16], ['8']]);
  const paid = calls.length, every = await lookup.logs(player, 'us', 'malganis');
  assert.deepEqual([every.all, every.list.length, calls.length], [true, 2, paid]);
  assert.equal((await lookup.logs({ ...player, key: 'c-d' }, 'us', 'malganis', 'New Dungeon')).all, true, 'a dungeon Warcraft Logs does not know: ask for all');
});

test('database points: parses wait for the reset', async () => {
  const limits = { limitPerHour: 1000, pointsSpentThisHour: 300, pointsResetIn: 600, databaseLimitPerHour: 250, databasePointsSpentThisHour: 100 };
  let errors;
  const { lookup, calls, clock } = setup((url, options) => {
    if (url.endsWith('/token') || JSON.parse(options.body).query.includes('worldData')) return wcl(null)(url, options);
    return reply({ data: { rateLimitData: limits, characterData: { character: { hidden: false } } }, errors });
  });
  await lookup.parses(player, 'us');
  assert.equal(lookup.used(), 0.4, 'the fuller of the two limits counts');
  errors = [{ message: 'No database points remaining.' }]; // refused before the counter is full
  await assert.rejects(lookup.parses({ ...player, key: 'a-b' }, 'us'), (e) => e.until === 600_000);
  const before = calls.length;
  await assert.rejects(lookup.parses({ ...player, key: 'c-d' }, 'us'), /parses limit reached, back in 10 min/);
  assert.equal(calls.length, before, 'not asked again');
  assert.equal(lookup.logsBack(), 10);
  clock.t = 600_001;
  errors = undefined;
  assert.equal(await lookup.parses({ ...player, key: 'a-b' }, 'us'), null);
});

test('teammates: everyone in the run except yourself', async () => {
  const who = (id, name, realm, cls, spec) => ({ character: { id, name, realm: { name: realm }, class: { name: cls }, spec: { name: spec } } });
  const { lookup, calls } = setup(async () => new Response(JSON.stringify({ roster: [who(1, 'Ann', "Mal'Ganis", 'Demon Hunter', 'Havoc'), who(2, 'Bob', 'Area 52', 'Hunter', 'Beast Mastery'), who(3, 'Ann', 'Illidan', 'Mage', 'Frost')] })));
  const { season, team } = await lookup.teammates({ name: 'Ann', realm: 'MalGanis' }, { id: 5, url: 'https://raiderio.com/mythic-plus-runs/season-mn-2/5-12-murder-row' });
  assert.deepEqual([season, team.map((p) => `${p.name} ${p.spec} ${p.class}`)], ['season-mn-2', ['Bob Beast Mastery Hunter', 'Ann Frost Mage']]);
  assert.match(String(calls.at(-1).url), /run-details\?season=season-mn-2&id=5$/);
  assert.equal(await lookup.teammates({ name: 'Ann', realm: 'MalGanis' }, { id: 5 }), null);
});

test('useDungeon: logs of the whole season also go when the dungeon becomes known', () => {
  const found = { rio: 1, here: null, wcl: 1, logs: { data: { all: true } }, opened: new Set() };
  useDungeon(found, 'Murder Row');
  assert.deepEqual(found, { rio: 1, here: 'Murder Row' });
  found.logs = 2;
  useDungeon(found, 'Murder Row');
  assert.equal(found.logs, 2);
});
