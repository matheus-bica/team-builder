const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { compareAddon, find, install, markNew, pack, newer } = require('../src/update');

const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
const key = publicKey.export({ format: 'der', type: 'spki' }).toString('base64'), b64 = (s) => Buffer.from(s).toString('base64');
const look = (body, more = {}) => find({ fetch: async () => new Response(body), version: '1.1.0', electron: '45.8.2', key, ...more });
const release = (more = {}) => ({ version: '1.2.0', electron: '45.8.2', files: { 'src/main.js': b64('new') }, ...more });

test('update: only a newer version counts, and another Electron needs the full download', async () => {
  assert.deepEqual([newer('1.10.0', '1.9.9'), newer('1.1.0', '1.1.0'), newer('1.0.9', '1.1.0')], [true, false, false]);
  assert.deepEqual(await look(pack(release(), privateKey)), { version: '1.2.0', files: { 'src/main.js': b64('new') } });
  assert.equal(await look(pack(release({ version: '1.1.0' }), privateKey)), null);
  assert.deepEqual(await look(pack(release({ electron: '46.0.0' }), privateKey)), { version: '1.2.0', files: null });
});

test('update: every version since the one before the update is marked new', () => {
  const news = ['1.10.0', '1.9.0', '1.8.0'].map((version) => ({ version })), since = (v) => markNew(news, v).filter((n) => n.isNew).map((n) => n.version);
  assert.deepEqual([since('1.8.0'), since('1.9.0'), since(undefined)], [['1.10.0', '1.9.0'], ['1.10.0'], ['1.10.0']]);
});

test('update: refuses another signature, a changed file and paths outside the app', async () => {
  await assert.rejects(look(pack(release(), crypto.generateKeyPairSync('ed25519').privateKey)), /not signed/);
  const changed = JSON.parse(pack(release(), privateKey));
  changed.data = JSON.parse(pack(release({ version: '9.0.0' }), privateKey)).data;
  await assert.rejects(look(JSON.stringify(changed)), /not signed/);
  for (const name of ['src/../../evil.js', '/etc/x', 'evil.exe', 'src\\..\\x']) await assert.rejects(look(pack(release({ files: { [name]: '' } }), privateKey)), /outside/);
  await assert.rejects(look('', { fetch: async () => new Response('', { status: 404 }) }), /no update file/);
});

test('update: replaces the whole app folder, and keeps the old one when a file cannot be written', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'tb-')), dir = path.join(root, 'app');
  fs.mkdirSync(path.join(dir, 'src'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'src', 'gone.js'), 'old');
  assert.throws(() => install(dir, { src: b64('a file'), 'src/main.js': b64('new') }));
  assert.deepEqual(fs.readdirSync(path.join(dir, 'src')), ['gone.js']);
  install(dir, { 'src/main.js': b64('new'), 'package.json': b64('{}') });
  assert.deepEqual([fs.readdirSync(root), fs.readdirSync(path.join(dir, 'src')), fs.readFileSync(path.join(dir, 'src', 'main.js'), 'utf8')], [['app'], ['main.js'], 'new']);
  fs.rmSync(root, { recursive: true });
});

test('update: knows whether the addon is in the game folder, which version, and if it is the right one', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tb-')), files = { 'TeamBuilder.toc': Buffer.from('## Title: x\r\n## Version: 1.6\r\n'), 'TeamBuilder.lua': Buffer.from('new') };
  assert.deepEqual(compareAddon(path.join(dir, 'none'), files), { installed: false, version: null, next: '1.6', same: false });
  fs.writeFileSync(path.join(dir, 'TeamBuilder.toc'), '## Version: 1.5\n');
  assert.deepEqual(compareAddon(dir, files), { installed: true, version: '1.5', next: '1.6', same: false });
  for (const [name, contents] of Object.entries(files)) fs.writeFileSync(path.join(dir, name), contents);
  assert.deepEqual(compareAddon(dir, files), { installed: true, version: '1.6', next: '1.6', same: true });
  fs.rmSync(dir, { recursive: true });
});
