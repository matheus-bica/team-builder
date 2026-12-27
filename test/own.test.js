const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pack, read, write } = require('../src/own');

test('your own answers survive a restart, other people and unfinished answers are not kept', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'own-')), file = path.join(dir, 'own.json');
  const season = { dungeons: [{ name: 'Murder Row' }], raids: [], at: 5 };
  write(file, pack(new Map([
    ['me a', { role: 'HEALER', openLog: 'x', rio: { status: 'ok', data: { score: 3000 }, at: 7, busy: true, stale: 'old' }, logs: { status: 'loading' }, wcl: { status: 'error', message: 'no' } }],
    ['b', { rio: { status: 'ok', data: {} } }],
  ]), season));
  assert.deepStrictEqual(read(file), { version: 2, season, own: [['me a', { role: 'HEALER', rio: { status: 'ok', data: { score: 3000 }, at: 7 } }]] });
  fs.writeFileSync(file, '{"version":2,"own":');
  assert.deepStrictEqual(read(file).own, []);
  assert.deepStrictEqual(read(path.join(dir, 'missing')).own, []);
  fs.rmSync(dir, { recursive: true });
});
