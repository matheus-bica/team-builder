// Answers about your own characters, kept on disk so My parses is there at once after a restart.
const fs = require('node:fs');

const VERSION = 2; // raise it when the shape of an answer changes, so old files are ignored
const SETTLED = ['ok', 'none', 'hidden'];

function pack(results, season) {
  const own = [...results].filter(([key]) => key.startsWith('me ')).map(([key, { role, ...parts }]) => [key, {
    role, ...Object.fromEntries(Object.entries(parts).filter(([, p]) => SETTLED.includes(p?.status)).map(([name, { status, data, at }]) => [name, { status, data, at }])),
  }]);
  return { version: VERSION, season, own };
}

function read(file) {
  try {
    const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (saved.version === VERSION && Array.isArray(saved.own) && Array.isArray(saved.season?.dungeons) && Array.isArray(saved.season.raids)) return saved;
  } catch { /* first start, or a damaged file: everything is looked up again */ }
  return { season: { dungeons: [], raids: [], at: 0 }, own: [] };
}

function write(file, saved) {
  fs.writeFileSync(`${file}.tmp`, JSON.stringify(saved));
  fs.renameSync(`${file}.tmp`, file);
}

// Warcraft Logs answers about anyone, until they expire.
function readAnswers(file) {
  try {
    const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (saved.version === VERSION && Array.isArray(saved.answers)) return saved.answers;
  } catch { /* as above */ }
  return [];
}
const writeAnswers = (file, answers) => write(file, { version: VERSION, answers });

module.exports = { pack, read, write, readAnswers, writeAnswers };
