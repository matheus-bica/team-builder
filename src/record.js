// How reliably a player times keys: per dungeon and spec, the finished runs at the highest level they did.
const { plain } = require('./names');
const SAME_RUN = 10 * 60_000; // both sites know many of the same runs, a few minutes apart at most

// Every known run once. When both sites have it, Raider.IO's entry gets the parse from Warcraft Logs.
function mergeRuns(raiderio, logged) {
  const runs = raiderio.map((r) => ({ ...r })), known = [...runs];
  for (const run of logged) {
    const twin = known.find((r) => plain(r.dungeon) === plain(run.dungeon) && r.level === run.level && Math.abs(r.start - run.start) < SAME_RUN);
    if (twin) Object.assign(twin, { percent: run.percent, log: run.log });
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

module.exports = { keyRecord, mergeRuns };
