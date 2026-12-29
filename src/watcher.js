// Finds the addon's screenshots, hands over their text and deletes them. Other screenshots are never touched.
const fs = require('node:fs');
const path = require('node:path');
const { decodeBitmap } = require('./message');

const SHOT = /^WoWScrnShot_\d+_\d+\.(jpe?g|png)$/i;
const FRESH = 60_000; // older pictures are leftovers: delete them, do not show them
const TRIES = 4;

// load(file) returns { bitmap, width, height }. since: ignore files older than this time (ms).
function createWatcher({ dir, load, onText, onUnread = () => {}, since, now = Date.now }) {
  const done = new Set(), pending = new Map();
  return function tick() {
    let names;
    try { names = fs.readdirSync(dir).filter((n) => SHOT.test(n)); } catch { return; } // WoW creates the folder on first use
    for (const name of done) if (!names.includes(name)) done.delete(name);
    const found = [];
    for (const name of names) {
      if (done.has(name)) continue;
      const file = path.join(dir, name);
      let stat;
      try { stat = fs.statSync(file); } catch { continue; }
      if (stat.mtimeMs < since) { done.add(name); continue; }
      found.push({ name, file, size: stat.size, time: stat.mtimeMs });
    }
    for (const { name, file, size, time } of found.sort((a, b) => a.time - b.time)) {
      const seen = pending.get(name) ?? { size: -1, tries: 0 };
      if (!size || seen.size !== size) { pending.set(name, { ...seen, size }); continue; } // still being written
      let text = null;
      try {
        const { bitmap, width, height } = load(file);
        text = decodeBitmap(bitmap, width, height);
      } catch { /* half-written or not a picture: retried below */ }
      if (text === null && seen.tries + 1 < TRIES) { pending.set(name, { size, tries: seen.tries + 1 }); continue; }
      pending.delete(name);
      done.add(name);
      if (text === null) { onUnread(); continue; }
      if (now() - time < FRESH) onText(text);
      try { fs.unlinkSync(file); } catch (e) { console.error(`Could not delete ${file}: ${e.message}`); }
    }
  };
}

module.exports = { createWatcher };
