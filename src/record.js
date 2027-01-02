// How reliably a player times keys: per dungeon and spec, the finished runs at the highest level they did.
const { plain } = require('./names');
const { roleOf } = require('./teams');
const SAME_RUN = 10 * 60_000; // both sites know many of the same runs, a few minutes apart at most

// Every known run once. When both sites have it, Raider.IO's entry gets the parse from Warcraft Logs.
function mergeRuns(raiderio, logged) {
  const runs = raiderio.map((r) => ({ ...r })), known = [...runs];
  for (const run of logged) {
    const twin = known.find((r) => plain(r.dungeon) === plain(run.dungeon) && r.level === run.level && Math.abs(r.start - run.start) < SAME_RUN);
    if (twin) Object.assign(twin, { percent: run.percent, amount: run.amount, log: run.log });
    else runs.push(run);
  }
  return runs.sort((a, b) => b.start - a.start);
}

// Runs are { dungeon, spec, level, timed, start }. Unfinished keys are on neither site, so they cannot be counted.
function keyRecord(runs) {
  const groups = new Map();
  for (const run of runs) {
    if (!run.spec || run.timed === null) continue;
    const id = `${plain(run.dungeon)} ${plain(run.spec)}`, group = groups.get(id);
    if (!group || run.level > group.level) groups.set(id, { dungeon: run.dungeon, spec: run.spec, level: run.level, timed: Number(run.timed), tried: 1 });
    else if (run.level === group.level) { group.tried += 1; group.timed += Number(run.timed); }
  }
  return [...groups.values()].sort((a, b) => b.level - a.level || b.tried - a.tried);
}

// The best key finished in time in one dungeon, from any site or the game. Keys over time do not count.
// Of equal keys the one played as what they applied for (player: { role, spec }) goes first. limit: the dungeon's timer. A key goes up 2 levels with 20% of it left and 3 with 40%, so the time tells the upgrades.
function bestRun(runs, limit, player) {
  const fits = (r) => (!r.spec || !player?.role || roleOf(r.spec) !== player.role ? 0 : r.spec === player.spec ? 2 : 1);
  const [best] = runs.filter(Boolean).map((r) => (r.ms && limit ? { ...r, limit, timed: r.ms <= limit, upgrades: r.ms <= limit * 0.6 ? 3 : r.ms <= limit * 0.8 ? 2 : 1 } : { ...r, limit: r.limit ?? null }))
    .filter((r) => r.timed !== false)
    .sort((a, b) => b.level - a.level || fits(b) - fits(a) || (a.ms ?? Infinity) - (b.ms ?? Infinity));
  return best ? { level: best.level, timed: true, upgrades: best.upgrades, ms: best.limit ? best.ms : null, limit: best.limit, spec: best.spec ?? null, score: best.score ?? null } : null;
}

// The highest timed parse at their top timed level, in the same role. Logs over time and lower keys never count.
function logOf(run, logs) {
  return (run && logs.filter((l) => l.level === run.level && l.timed !== false && (!l.spec || !run.spec || roleOf(l.spec) === roleOf(run.spec)))
    .sort((a, b) => (b.percent ?? -1) - (a.percent ?? -1))[0]) ?? null;
}

module.exports = { bestRun, keyRecord, logOf, mergeRuns };
