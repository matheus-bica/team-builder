// Reads the addon's message, from WoW's log or from a picture, and its text. Keep in step with addon/TeamBuilder/TeamBuilder.lua.
const COLS = 128;
const REGIONS = { 1: 'us', 2: 'kr', 3: 'eu', 4: 'tw', 5: 'cn' };

function adler32(bytes) {
  let a = 1, b = 0;
  for (const byte of bytes) { a = (a + byte) % 65521; b = (b + a) % 65521; }
  return b * 65536 + a;
}

const MAGIC = Buffer.from('GLA1');

// The text in a complete message, or null when it is damaged.
function unframe(bytes) {
  if (bytes.length < 10 || !bytes.subarray(0, 4).equals(MAGIC)) return null;
  const text = bytes.subarray(10);
  return text.length === bytes.readUInt16BE(4) && adler32(text) === bytes.readUInt32BE(6) ? text.toString('utf8') : null;
}

const MAX_DOWN = 240; // WoW moves its whole interface down below the camera notch of a MacBook

// Heights of a cell compared with its width, likeliest first. WoW can stretch a screenshot in one direction.
const STRETCH = [0, ...Array.from({ length: 30 }, (_, i) => [-(i + 1), i + 1]).flat()].map((n) => 1 + n * 0.004);

// bgra: 4 bytes per pixel. Returns the addon's text, or null if there is no intact code.
function decodeBitmap(bgra, width, height) {
  // One cell: true, false, or null outside the picture.
  const bit = (i, cell, tall, down) => {
    const x = Math.floor((i % COLS + 0.5) * cell), y = down + Math.floor((Math.floor(i / COLS) + 0.5) * tall);
    if (x >= width || y >= height) return null;
    const at = (y * width + x) * 4;
    return bgra[at] + bgra[at + 1] + bgra[at + 2] > 382;
  };
  const read = (count, cell, tall, down) => {
    const out = Buffer.alloc(count);
    for (let i = 0; i < count * 8; i++) {
      const on = bit(i, cell, tall, down);
      if (on === null) return null;
      if (on) out[i >> 3] |= 128 >> (i % 8);
    }
    return out;
  };
  const starts = (cell, down) => {
    for (let i = 0; i < 32; i++) if (bit(i, cell, cell, down) !== ((MAGIC[i >> 3] & (128 >> (i % 8))) !== 0)) return false;
    return true;
  };
  for (let down = 0; down <= MAX_DOWN; down++) {
    // The screenshot may be scaled compared with the screen, so try every plausible cell size.
    for (let step = 100; step <= 425; step++) {
      const cell = step / 50;
      if (!starts(cell, down)) continue;
      const head = read(10, cell, cell, down); // the first row, so the height does not matter yet
      if (!head) continue;
      for (const stretch of STRETCH) {
        const all = read(10 + head.readUInt16BE(4), cell, cell * stretch, down);
        const text = all && unframe(all);
        if (text !== null) return text;
      }
    }
  }
  return null;
}

function player(fullName, extra) {
  const cut = fullName.indexOf('-');
  return { key: fullName.toLowerCase(), name: fullName.slice(0, cut), realm: fullName.slice(cut + 1), ...extra };
}

function parseMessage(text) {
  const [head, ...lines] = text.split('\n');
  const [kind, , total, hidden, region, activity, difficulty, teamSize, keyLevel, me, meClass, meRole, meSpec] = head.split('\t');
  const everyone = lines.filter(Boolean).map((line) => {
    const [id, name, cls, role, ilvl, score, spec, status = 'applied', leaver, main, mainPrevious, level, timed, relation] = line.split('\t');
    return player(name, { group: id, class: cls, role, ilvl: Number(ilvl), score: Number(score), spec, status, leaver: leaver === '1', main: Number(main) || 0, mainPrevious: Number(mainPrevious) || 0,
      gameBest: Number(level) ? { level: Number(level), timed: timed === '1' } : null, relation: relation || null }); // gameBest: in the listed dungeon
  });
  const team = everyone.filter((p) => p.group === 'T'), others = everyone.filter((p) => p.group !== 'T');
  const active = (p) => ['applied', 'invited'].includes(p.status);
  return {
    kind, total: Number(total), hidden: Number(hidden), region: REGIONS[region] ?? null, activity: activity || null, difficulty: Number(difficulty),
    teamSize: Number(teamSize), keyLevel: Number(keyLevel) || null,
    me: me ? player(me, { class: meClass, role: meRole, spec: meSpec }) : null, team, players: others.filter(active),
    left: others.filter((p) => !active(p) && !team.some((t) => t.key === p.key)),
  };
}

// Names copied from the /tb window, one Name-Realm per line.
function parsePaste(text) {
  const names = [...new Set(text.split(/[\n,;]+/).map((n) => n.trim()).filter((n) => /^[^\s-]+-\S.*$/.test(n)))];
  return names.slice(0, 40).map((n) => player(n, { group: n, class: '', role: '', ilvl: 0, score: 0, spec: '' }));
}

module.exports = { decodeBitmap, unframe, parseMessage, parsePaste };
