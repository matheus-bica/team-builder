// Raider.IO (score, runs) and Warcraft Logs (parses, log links).
const { plain } = require('./names');
const { roleOf } = require('./teams');

const RIO = 'https://raider.io/api/v1';
const WCL = 'https://www.warcraftlogs.com';
const EXPANSION = 11; // shortcut: Midnight only, raise it when the next expansion launches
const MINUTE = 60_000;
const KEEP_MINUTES = 20, KEEP = KEEP_MINUTES * MINUTE; // a fast key takes less than half an hour

const sameDungeon = (a, b) => plain(a) === plain(b);
// "Murder Row (Mythic Keystone)" -> "Murder Row"
const findDungeon = (listed, names) => (listed && names.find((n) => plain(listed).includes(plain(n)))) || null;
// WoW's raid difficulties, and what Warcraft Logs and Raider.IO call them.
const DIFFICULTIES = { 14: { id: 3, name: 'Normal' }, 15: { id: 4, name: 'Heroic' }, 16: { id: 5, name: 'Mythic' } };
// The logs of a player belong to the dungeon you listed. All of them go when it changes, also those of the whole season,
// or that player shows every dungeon without Load buttons. What was asked before still comes from the cache.
function useDungeon(found, here) {
  if (found.here === here) return;
  for (const part of ['wcl', 'logs', 'opened']) delete found[part];
  found.here = here;
}
const guessSlug = (realm) => realm.replace(/(\p{Ll})([\p{Lu}\d])/gu, '$1-$2').replace(/['’]/g, '').toLowerCase();

const logUrl = ({ code, fightID }) => `${WCL}/reports/${encodeURIComponent(code)}#fight=${Number(fightID)}`;

const RUN_LISTS = ['best', 'recent', 'highest_level', 'weekly_highest_level', 'previous_weekly_highest_level'].map((n) => `mythic_plus_${n}_runs`);

function run(r) {
  return {
    dungeon: r.dungeon, level: r.mythic_level, timed: r.num_keystone_upgrades > 0, upgrades: r.num_keystone_upgrades,
    ms: r.clear_time_ms, limit: r.par_time_ms, date: r.completed_at, score: r.score, url: r.url,
    spec: r.spec?.name ?? null, start: Date.parse(r.completed_at) - r.clear_time_ms,
  };
}

// saved: what answers() gave before the app closed.
function createLookup({ fetch, now = Date.now, credentials, saved = [] }) {
  const cache = new Map(saved.filter(([, hit]) => hit.until > now())), paused = {};
  let token = null, spent = null;

  // Keeps good answers for a while and never keeps failures.
  async function cached(key, minutes, load) {
    const hit = cache.get(key);
    if (hit && hit.until > now()) return hit.value;
    const entry = { value: load(), at: now(), until: now() + minutes * MINUTE };
    cache.set(key, entry);
    try { return entry.value = await entry.value; } catch (e) { if (cache.get(key) === entry) cache.delete(key); throw e; }
  }

  // Parses and logs have a smaller limit of their own, "database points". Without those the rest still works.
  const PARSES = 'Warcraft Logs parses';
  function checkLimit(site) {
    if (paused[site] > now()) throw Object.assign(new Error(`${site} limit reached, back in ${Math.ceil((paused[site] - now()) / MINUTE)} min`), { until: paused[site] });
  }

  async function request(site, url, options) {
    checkLimit(site);
    let res;
    try { res = await fetch(url, { ...options, signal: AbortSignal.timeout(15_000) }); }
    catch { throw new Error(`${site} did not answer`); }
    if (res.status === 429) {
      paused[site] = now() + (Number(res.headers.get('retry-after')) || 60) * 1000;
      checkLimit(site);
    }
    return res;
  }

  function dungeons() {
    return cached('dungeons', 24 * 60, async () => {
      const res = await request('Raider.IO', `${RIO}/mythic-plus/static-data?expansion_id=${EXPANSION}`);
      if (!res.ok) throw new Error('Raider.IO is having problems');
      const { seasons } = await res.json();
      const current = seasons.filter((s) => s.is_main_season && Date.parse(s.starts.us) <= now())
        .sort((a, b) => Date.parse(b.starts.us) - Date.parse(a.starts.us))[0];
      return current.dungeons.map((d) => ({ name: d.name, icon: d.icon_url, art: d.background_image_url }));
    });
  }

  function raids() {
    return cached('raids', 24 * 60, async () => {
      const res = await request('Raider.IO', `${RIO}/raiding/static-data?expansion_id=${EXPANSION}`);
      if (!res.ok) throw new Error('Raider.IO is having problems');
      return (await res.json()).raids.map((r) => ({ name: r.name, slug: r.slug, current: Date.parse(r.starts?.us) <= now() && now() < Date.parse(r.ends?.us), bosses: r.encounters.map((e) => e.name) }));
    });
  }

  // Resolves to null when Raider.IO does not know the character.
  function profile(player, region) {
    return cached(`rio ${region} ${player.key}`, 10, async () => {
      const query = new URLSearchParams({
        region, realm: player.realm, name: player.name,
        fields: `mythic_plus_scores_by_season:current:previous,raid_progression,${RUN_LISTS.join(',').replace('recent_runs', 'recent_runs:20')}`, // 20 is the most it gives, 10 without asking
      });
      const res = await request('Raider.IO', `${RIO}/characters/profile?${query}`);
      const body = await res.json().catch(() => null);
      if (res.status === 400 && /could not find/i.test(body?.message ?? '')) return null;
      if (!res.ok || !body) throw new Error('Raider.IO is having problems');
      const season = body.mythic_plus_scores_by_season?.[0];
      const runs = new Map(RUN_LISTS.flatMap((list) => body[list] ?? []).map((r) => [r.keystone_run_id, r]));
      return {
        score: season?.scores.all ?? 0, previous: body.mythic_plus_scores_by_season?.[1]?.scores.all ?? 0,
        roleScores: { TANK: season?.scores.tank ?? 0, HEALER: season?.scores.healer ?? 0, DAMAGER: season?.scores.dps ?? 0 }, color: season?.segments?.all?.color ?? null,
        portrait: body.thumbnail_url ?? null, realm: body.realm, slug: body.profile_url.split('/').at(-2), spec: body.active_spec_name, race: body.race ?? null, class: (body.class ?? '').replace(/ /g, '').toUpperCase(), role: { TANK: 'TANK', HEALING: 'HEALER' }[body.active_spec_role] ?? 'DAMAGER', url: body.profile_url,
        best: (body.mythic_plus_best_runs ?? []).map(run), recent: (body.mythic_plus_recent_runs ?? []).slice(0, 10).map(run),
        progress: body.raid_progression ?? {},
        runs: [...runs.values()].map((r) => ({ dungeon: r.dungeon, level: r.mythic_level, timed: r.num_keystone_upgrades > 0, spec: r.spec?.name ?? null, start: Date.parse(r.completed_at) - r.clear_time_ms, ms: r.clear_time_ms, limit: r.par_time_ms, id: r.keystone_run_id, url: r.url })),
      };
    });
  }

  // Who else was in a finished key: their class and spec. Free, but only for the runs that Raider.IO lists on a profile.
  async function teammates(player, { url, id }) {
    const season = /\/mythic-plus-runs\/([^/]+)\//.exec(url ?? '')?.[1];
    if (!season) return null;
    const res = await request('Raider.IO', `${RIO}/mythic-plus/run-details?${new URLSearchParams({ season, id })}`);
    if (!res.ok) throw new Error('Raider.IO is having problems');
    const people = ((await res.json()).roster ?? []).map(({ character: c }) => ({ id: c.id, name: c.name, realm: c.realm?.name ?? '', class: c.class?.name, spec: c.spec?.name }));
    return { season, team: people.filter((p) => p.class && p.spec && !(plain(p.name) === plain(player.name) && plain(p.realm) === plain(player.realm))) };
  }

  async function login() {
    if (token?.until > now()) return token.value;
    const { id, secret } = credentials();
    const res = await request('Warcraft Logs', `${WCL}/oauth/token`, {
      method: 'POST', body: new URLSearchParams({ grant_type: 'client_credentials' }),
      headers: { authorization: `Basic ${Buffer.from(`${id}:${secret}`).toString('base64')}` },
    });
    if (res.status === 400 || res.status === 401) throw new Error('Warcraft Logs rejected the API key');
    if (!res.ok) throw new Error('Warcraft Logs is having problems');
    const body = await res.json();
    token = { value: body.access_token, until: now() + (body.expires_in - 60) * 1000 };
    return token.value;
  }

  async function graphql(query, variables) {
    const parses = /Rankings\(/.test(query);
    if (parses) checkLimit(PARSES);
    const send = async () => request('Warcraft Logs', `${WCL}/api/v2/client`, {
      method: 'POST', body: JSON.stringify({ query, variables }),
      headers: { authorization: `Bearer ${await login()}`, 'content-type': 'application/json' },
    });
    let res = await send();
    if (res.status === 401) { token = null; res = await send(); }
    if (!res.ok) throw new Error('Warcraft Logs is having problems');
    const { data, errors } = await res.json();
    if (!data) throw new Error(`Warcraft Logs: ${errors?.[0]?.message ?? 'empty answer'}`);
    const limit = data.rateLimitData;
    if (limit) {
      const until = now() + limit.pointsResetIn * 1000, database = limit.databaseLimitPerHour ? limit.databasePointsSpentThisHour / limit.databaseLimitPerHour : 0;
      spent = { share: Math.max(limit.pointsSpentThisHour / limit.limitPerHour, database), until };
      const refused = parses && errors?.some((e) => /database points/i.test(e.message));
      if (database >= 0.98 || refused) paused[PARSES] = until;
      if (refused) checkLimit(PARSES);
    }
    if (limit && limit.pointsSpentThisHour >= limit.limitPerHour * 0.98) {
      paused['Warcraft Logs'] = now() + limit.pointsResetIn * 1000;
    }
    return { data, errors };
  }

  function season() {
    return cached('wcl season', 24 * 60, async () => {
      const { data } = await graphql('{ worldData { zones { id name frozen partitions { id default } encounters { id name } } } }');
      const zone = data.worldData.zones.find((z) => z.name.startsWith('Mythic+') && !z.frozen);
      if (!zone) throw new Error('Warcraft Logs has no current Mythic+ season');
      return { zone: zone.id, partition: (zone.partitions?.find((p) => p.default) ?? zone.partitions?.[0])?.id ?? 1, zones: data.worldData.zones };
    });
  }

  const LIMIT = 'rateLimitData { limitPerHour pointsSpentThisHour pointsResetIn databaseLimitPerHour databasePointsSpentThisHour }';
  // Healers are ranked on healing, tanks and damage dealers on damage.
  const metric = (player) => (player.role === 'HEALER' ? 'hps' : 'dps');
  const who = (player, region, slug) => ({ name: player.name, slug: slug ?? guessSlug(player.realm), region: region.toUpperCase() });

  // Everything logged by a player in these dungeons. Each dungeon costs a point, so only the missing ones are asked.
  // Per dungeon: null for an unknown character, { hidden } when the player hides their logs, or a list of runs.
  async function ranks(player, region, slug, ids) {
    const { partition } = await season();
    const key = (id) => `logs ${region} ${player.key} ${metric(player)} ${id}`;
    const missing = ids.filter((id) => !(cache.get(key(id))?.until > now()));
    const asked = missing.length ? ask() : null;
    async function ask() {
      const { data, errors } = await graphql(`query($name: String!, $slug: String!, $region: String!, $partition: Int) {
        ${LIMIT}
        characterData { character(name: $name, serverSlug: $slug, serverRegion: $region) {
          hidden
          ${missing.map((id) => `e${Number(id)}: encounterRankings(encounterID: ${Number(id)}, partition: $partition, metric: ${metric(player)}, byBracket: true)`).join('\n')} } } }`,
      { ...who(player, region, slug), partition });
      const character = data.characterData?.character;
      if (character && !character.hidden && errors) throw new Error(`Warcraft Logs: ${errors[0].message}`);
      return character;
    }
    return Promise.all(ids.map((id) => cached(key(id), KEEP_MINUTES, async () => {
      const character = await asked;
      if (!character) return null;
      if (character.hidden) return { hidden: true };
      const found = character[`e${id}`]?.ranks;
      return (Array.isArray(found) ? found : []).map((r) => ({
        level: r.bracketData, spec: r.spec?.replace(/(\p{Ll})(\p{Lu})/gu, '$1 $2') ?? null, start: r.startTime,
        percent: r.rankPercent > 0 ? Math.floor(r.rankPercent) : null, // 0 means not ranked yet
        timed: r.medal ? r.medal !== 'none' : null, // "none" means the timer ran out
        amount: r.amount ?? null, // damage or healing per second
        ms: r.duration ?? null, score: r.score ?? null,
        code: r.report?.code ?? null, fight: Number(r.report?.fightID),
      }));
    })));
  }

  // With one or more dungeons only those are looked up, otherwise the whole season.
  async function perDungeon(player, region, slug, only) {
    const { zone, zones } = await season();
    const every = zones.find((z) => z.id === zone).encounters, some = every.filter((e) => [only].flat().some((name) => name && sameDungeon(e.name, name)));
    const chosen = some.length ? some : every, found = await ranks(player, region, slug, chosen.map((e) => e.id));
    return { hidden: found.some((f) => f?.hidden), all: chosen === every, dungeons: chosen.map((e, i) => ({ dungeon: e.name, runs: found[i] ?? [] })) };
  }

  // Best parse per dungeon. Resolves to null when there are no public logs, or { hidden }. Percentiles compare with the same key level.
  async function parses(player, region, slug, dungeon) {
    const { hidden, dungeons: found } = await perDungeon(player, region, slug, dungeon);
    if (hidden) return { hidden: true };
    const best = (runs) => Math.max(0, ...runs.map((r) => r.percent ?? 0)), fits = (r) => !r.spec || roleOf(r.spec) === player.role; // in the role they applied for, when there is one
    const list = found.map((d) => ({ dungeon: d.dungeon, percent: best(d.runs.filter(fits)) || best(d.runs) })).filter((d) => d.percent);
    return list.length ? { average: Math.floor(list.reduce((sum, r) => sum + r.percent, 0) / list.length), list } : null;
  }

  // Everything a player did in one raid season at one difficulty. Raids of the same season share it.
  function zoneRanks(player, region, slug, zone, difficulty) {
    return cached(`raid ${zone.id} ${difficulty.id} ${region} ${player.key} ${metric(player)}`, 60, async () => {
      const { data, errors } = await graphql(`query($name: String!, $slug: String!, $region: String!, $zone: Int, $difficulty: Int) {
        ${LIMIT}
        characterData { character(name: $name, serverSlug: $slug, serverRegion: $region) {
          hidden
          zoneRankings(zoneID: $zone, difficulty: $difficulty, metric: ${metric(player)}) } } }`,
      { ...who(player, region, slug), zone: zone.id, difficulty: difficulty.id });
      const character = data.characterData?.character;
      if (character && !character.hidden && !character.zoneRankings && errors) throw new Error(`Warcraft Logs: ${errors[0].message}`);
      return character ?? null;
    });
  }

  // Best parse and number of logged kills on every boss of one raid at one difficulty.
  async function raidParses(player, region, slug, raid, difficulty) {
    const isBoss = (e) => raid.bosses.some((b) => plain(b) === plain(e.name));
    const zone = (await season()).zones.find((z) => !z.frozen && z.encounters?.some(isBoss));
    if (!zone) throw new Error('Warcraft Logs does not list this raid');
    const character = await zoneRanks(player, region, slug, zone, difficulty);
    if (!character) return null;
    if (character.hidden) return { hidden: true };
    const rankings = Array.isArray(character.zoneRankings?.rankings) ? character.zoneRankings.rankings : [];
    const bosses = raid.bosses.map((name) => {
      const r = rankings.find((x) => plain(x.encounter.name) === plain(name));
      return { name, percent: r?.rankPercent > 0 ? Math.floor(r.rankPercent) : null, median: r?.medianPercent > 0 ? Math.floor(r.medianPercent) : null, kills: r?.totalKills ?? 0 };
    });
    const parsed = bosses.filter((b) => b.percent !== null);
    if (!parsed.length && !bosses.some((b) => b.kills)) return null;
    return { average: parsed.length ? Math.floor(parsed.reduce((sum, b) => sum + b.percent, 0) / parsed.length) : 0, bosses };
  }

  // The logs of each dungeon, highest keys first, and every logged run. all: the whole season, not only the chosen dungeons.
  async function logs(player, region, slug, only) {
    const { hidden, all, dungeons: found } = await perDungeon(player, region, slug, only);
    if (hidden) return { hidden: true };
    const url = (r) => logUrl({ code: r.code, fightID: r.fight });
    return {
      all, dungeons: found.map((d) => d.dungeon),
      list: found.flatMap((d) => d.runs.filter((r) => r.code).sort((a, b) => b.level - a.level || b.percent - a.percent).slice(0, 20)
        .map((r) => ({ dungeon: d.dungeon, level: r.level, percent: r.percent, amount: r.amount, spec: r.spec, timed: r.timed, ms: r.ms, score: r.score, date: r.start, code: r.code, fight: r.fight, url: url(r) }))),
      runs: found.flatMap((d) => d.runs.map(({ code, fight, score, ...r }) => ({ dungeon: d.dungeon, ...r, log: code ? url({ code, fight }) : null }))),
    };
  }

  // Signs in again and asks one small question, about the season and not a player, so it needs no character. Returns the share of the hour's points used.
  async function check() {
    token = null;
    const { data, errors } = await graphql(`{ ${LIMIT} worldData { zones { id name } } }`);
    if (!data.worldData?.zones?.length) throw new Error(`Warcraft Logs: ${errors?.[0]?.message ?? 'empty answer'}`);
    return used();
  }

  const forget = () => { cache.clear(); token = null; delete paused['Warcraft Logs']; delete paused[PARSES]; };
  // Season lists do not change, everything about a player does.
  // Everyone, or only one player. Warcraft Logs answers cost points, so recent ones are kept.
  const refresh = (player = '', keep = KEEP) => {
    for (const [key, { at }] of cache) {
      if (/^(rio|wcl|logs|raid) /.test(key) && key !== 'wcl season' && `${key} `.includes(` ${player}${player && ' '}`) && (key.startsWith('rio ') || now() - at >= keep)) cache.delete(key);
    }
  };
  // Finished answers of Warcraft Logs, to keep on disk: without them every restart pays for everyone again.
  const answers = () => [...cache].filter(([key, { value, until }]) => /^(wcl|logs|raid) /.test(key) && until > now() && !(value instanceof Promise));
  // Minutes until Warcraft Logs answers again, 0 when it does.
  const logsBack = () => Math.max(0, Math.ceil((Math.max(paused['Warcraft Logs'] ?? 0, paused[PARSES] ?? 0) - now()) / MINUTE));
  // Share of this hour's Warcraft Logs allowance already used, 0 to 1.
  const used = () => (spent?.until > now() ? spent.share : 0);
  return { check, used, logsBack, answers, refresh, dungeons, raids, profile, teammates, parses, raidParses, logs, forget };
}

module.exports = { createLookup, KEEP, DIFFICULTIES, findDungeon, sameDungeon, useDungeon, guessSlug };
