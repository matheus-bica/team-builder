// Follows WoW's own log file, where the addon writes the applicant list, and hands over the newest text. Never changes the file.
const fs = require('node:fs');
const { unframe } = require('./message');

const FRESH = 60_000; // an older file is from an earlier game
const MOST = 2_000_000; // bytes to read at once: far more than one list with its filler
const LINE = /TeamBuilder (\d+)\.(\d+)\/(\d+) ([0-9a-f]+)\s*$/;

function createLogReader({ file, onText, onUnread = () => {}, now = Date.now }) {
  let at = null, rest = '', parts = []; // at: how far it was read
  return function tick() {
    let stat;
    try { stat = fs.statSync(file); } catch { at = 0; return; } // WoW was never started
    if (at === null) at = now() - stat.mtimeMs < FRESH ? 0 : stat.size;
    if (stat.size < at) { at = 0; rest = ''; parts = []; } // WoW starts a new file each time
    if (stat.size === at) return;
    const from = Math.max(at, stat.size - MOST), bytes = Buffer.alloc(stat.size - from);
    let count;
    try {
      const handle = fs.openSync(file, 'r');
      try { count = fs.readSync(handle, bytes, 0, bytes.length, from); } finally { fs.closeSync(handle); }
    } catch { onUnread(); return; }
    at = from + count;
    const lines = (rest + bytes.toString('latin1', 0, count)).split('\n');
    rest = lines.pop(); // not finished yet
    let newest = null;
    for (const line of lines) {
      const [, , part, total, hex] = LINE.exec(line) ?? [];
      if (!hex) continue;
      if (part === '1') parts = [];
      parts.push(hex);
      if (part === total) newest = unframe(Buffer.from(parts.join(''), 'hex')) ?? newest;
    }
    if (newest !== null) onText(newest);
  };
}

module.exports = { createLogReader };
