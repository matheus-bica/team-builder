// Which keys an applicant already did with you, on any of your characters.
const { plain } = require('./names');
const SAME_START = 60_000; // logs of one run from different players start seconds apart

const place = (run) => `${plain(run.dungeon)} ${run.level}`;

// characters: [{ name, runs }]. Runs as made by mergeRuns.
function indexRuns(characters) {
  const index = new Map();
  for (const { name, runs } of characters) {
    for (const run of runs) {
      if (!index.has(place(run))) index.set(place(run), []);
      index.get(place(run)).push({ run, name });
    }
  }
  return index;
}

function isSame(a, b) {
  if (a.id && b.id) return a.id === b.id; // Raider.IO gives everyone in the group the same run number
  if (a.log && a.log === b.log) return true;
  return Math.abs(a.start - b.start) < SAME_START;
}

// Newest first. url is the run on Raider.IO, or its log when Raider.IO does not list it.
function playedWith(runs, index) {
  return runs.flatMap((run) => {
    const mine = index.get(place(run))?.find((m) => isSame(run, m.run));
    if (!mine) return [];
    return [{ dungeon: run.dungeon, level: run.level, timed: run.timed ?? mine.run.timed, start: run.start, url: run.url ?? mine.run.url ?? run.log ?? mine.run.log ?? null, as: mine.name }];
  });
}

module.exports = { indexRuns, playedWith };
