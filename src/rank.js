// Orders applicants for the listed key or raid, and decides who passes the filter.
const { sameDungeon } = require('./lookup');
const { roleOf } = require('./teams');

// How much each part counts: 0 off, 1 low, 2 medium, 4 high. The user can change these in Settings.
const DEFAULTS = { parse: 4, level: 0, score: 0, main: 0, previous: 0 };
const RAID_DEFAULTS = { parse: 4, level: 2, score: 0, main: 0, previous: 0 }; // level: boss kills
const limit = (n) => Math.max(0, Math.min(100, n));
// The game knows the score of this moment, Raider.IO can be hours behind.
const scoreOf = (p) => p.score || p.rio?.data?.score || 0;
// A strong main counts for an alt. Without a known main, the player's own score stands.
const mainOf = (p) => Math.max(scoreOf(p), p.main ?? 0);
const previousOf = (p) => Math.max(p.rio?.data?.previous ?? 0, p.mainPrevious ?? 0);
const waiting = (part) => !part || part.status === 'loading';

// Boss kills in the listed raid and difficulty. A first kill gives half of a boss's points, five or more kills all of them.
const FULL_KILLS = 5;
function killPoints({ progress, raid }) {
  const killed = progress ? 100 * progress.killed / progress.total : 0;
  if (raid?.status !== 'ok') return raid?.status === 'hidden' || raid?.status === 'none' ? killed / 2 : killed; // no answer yet is not the player's fault
  const points = raid.data.bosses.map((b) => (b.kills ? 50 + 50 * (Math.min(b.kills, FULL_KILLS) - 1) / (FULL_KILLS - 1) : 0));
  return Math.max(killed / 2, points.reduce((a, b) => a + b, 0) / (points.length || 1)); // Raider.IO also knows kills nobody logged
}

// Returns key -> { total, score, level, parse, main, previous, log, counts }. log is the highest timed parse at their top timed level, which the row shows. counts is the one the order uses:
// the same, or without one in the role they applied for, the timed log in that role closest to your key.
function rank(players, { here, target, raid, weights = raid ? RAID_DEFAULTS : DEFAULTS }) {
  const runsOf = (p) => p.history.filter((r) => !here || sameDungeon(r.dungeon, here));
  const reached = (p) => Math.max(0, ...runsOf(p).filter((r) => r.timed !== false).map((r) => r.level));
  const behind = (of) => { const top = Math.max(0, ...players.map(of)); return (p) => (of(p) ? limit(100 - (top - of(p)) / 10) : 0); }; // 100 points behind the best costs 10
  const byScore = behind(scoreOf), byMain = behind(mainOf), byPrevious = behind(previousOf);
  const sum = Object.values(weights).reduce((a, b) => a + b, 0) || 1;
  const goal = target ?? Math.max(0, ...players.map(reached));
  const ranks = new Map(players.map((p) => {
    const site = raid ? p.raid : p.wcl;
    const fits = (l) => l?.percent != null && l.timed !== false && (!p.role || !l.spec || roleOf(l.spec) === p.role); // timed, and in the role they applied for: a tank's parse says nothing about a DPS
    let log = null, counts = null, parse = waiting(site) || site.status === 'error' ? 50 : 0; // no answer yet is not the player's fault, no logs is
    if (site?.status === 'ok') parse = site.data.average;
    if (!raid && here && p.logs?.status === 'ok') {
      const near = (l) => Math.abs(l.level - goal); // a great parse on an easy key says little
      log = p.keys?.find((k) => sameDungeon(k.dungeon, here))?.log ?? null;
      [counts = null] = fits(log) ? [log] : (p.logs.data?.list ?? []).filter((l) => fits(l) && sameDungeon(l.dungeon, here)).sort((a, b) => near(a) - near(b) || b.level - a.level || b.percent - a.percent);
    }
    // A parse on a higher key than yours is worth more, on a lower key less.
    if (!raid && here && site?.status === 'ok') parse = counts ? limit(counts.percent + 8 * (counts.level - goal)) : p.logs?.status === 'ok' ? 0 : p.parseHere ?? 0;
    const level = raid ? killPoints(p) : reached(p) ? limit(80 + 10 * (reached(p) - goal)) : 0;
    const parts = { score: byScore(p), level, parse, main: byMain(p), previous: waiting(p.rio) || p.rio.status === 'error' ? 50 : byPrevious(p) };
    return [p.key, { ...parts, total: Object.keys(DEFAULTS).reduce((all, part) => all + weights[part] * parts[part], 0) / sum + parts.score / 1000, log, counts }]; // the score only breaks ties
  }));
  return ranks;
}

// Roles a dungeon group still has room for. A member whose role is unknown takes no place.
const ROOM = { TANK: 1, HEALER: 1, DAMAGER: 3 };
const openRoles = (members) => Object.keys(ROOM).filter((role) => members.filter((m) => m.role === role).length < ROOM[role]);

// filter: { roles: ['HEALER'], classes: ['SHAMAN', 'DRUID Feral'] }. Anything still unknown about a player passes.
function matches(player, { roles, classes }) {
  const spec = player.spec || player.rio?.data?.spec;
  return (!roles.length || !player.role || roles.includes(player.role))
    && (!classes.length || !player.class || classes.some((c) => {
      const [cls, ...name] = c.split(' ');
      return cls === player.class && (!name.length || !spec || spec === name.join(' '));
    }));
}

module.exports = { DEFAULTS, RAID_DEFAULTS, rank, matches, openRoles };
