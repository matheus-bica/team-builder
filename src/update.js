// Finds a newer version on GitHub and puts it over this one. Only src, addon and assets change, Electron and the program itself stay.
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

const REPO = 'matheus-bica/team-builder', RELEASES = `https://github.com/${REPO}/releases/latest`;
// Only updates signed with the key on the maker's computer are accepted, so the GitHub account alone cannot send code to anyone.
const PUBLIC_KEY = 'MCowBQYDK2VwAyEAIhbeQsncoDR+yzia6f4wXbegLTok0u7mCKq1O8j6Srg=';
const PART = /^(package\.json|(src|addon|assets)\/[\w./-]+)$/;

const newer = (a, b) => {
  const [x, y] = [a, b].map((v) => v.split('.').map(Number));
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i];
  return false;
};

// Resolves to null when this is the latest version. files: path -> contents, or null when the new version needs another Electron.
async function find({ fetch, version, electron, key = PUBLIC_KEY }) {
  const get = async (name) => {
    let res;
    try { res = await fetch(`${RELEASES}/download/${name}`, { signal: AbortSignal.timeout(60_000) }); } catch { throw new Error('GitHub did not answer'); }
    if (!res.ok) throw new Error('GitHub has no update file');
    return Buffer.from(await res.arrayBuffer());
  };
  const { data, signature } = JSON.parse((await get('update.json')).toString());
  const body = Buffer.from(data, 'base64');
  if (!crypto.verify(null, body, { key: Buffer.from(key, 'base64'), format: 'der', type: 'spki' }, Buffer.from(signature, 'base64'))) throw new Error('The update is not signed by Team Builder');
  const update = JSON.parse(zlib.gunzipSync(body).toString());
  if (!/^\d+\.\d+\.\d+$/.test(update.version) || !newer(update.version, version)) return null;
  if (update.electron !== electron) return { version: update.version, files: null };
  if (!Object.keys(update.files).every((name) => PART.test(name) && !name.includes('..'))) throw new Error('The update has a file outside the app');
  return { version: update.version, files: update.files };
}

// Marks what came after `since`, the version before the last update. Without it (an app from before 1.6.0) only the newest is new.
const markNew = (news, since) => news.map((n, i) => ({ ...n, isNew: since ? newer(n.version, since) : i === 0 }));

// Writes everything next to the app first, so a full disk or a locked file leaves the working version alone.
function install(dir, files) {
  const next = `${dir}.new`, old = `${dir}.old`;
  for (const left of [next, old]) fs.rmSync(left, { recursive: true, force: true });
  for (const [name, contents] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(next, name)), { recursive: true });
    fs.writeFileSync(path.join(next, name), Buffer.from(contents, 'base64'));
  }
  fs.renameSync(dir, old);
  try { fs.renameSync(next, dir); } catch (e) { fs.renameSync(old, dir); throw e; }
  try { fs.rmSync(old, { recursive: true, force: true }); } catch { /* gone with the next update */ }
}

// The addon in the game folder compared with the one it should be. dir: its folder in WoW. files: name -> contents of the new one.
function compareAddon(dir, files) {
  const versionOf = (toc) => /^## Version: *(\S+)/m.exec(toc ?? '')?.[1] ?? null, read = (name) => { try { return fs.readFileSync(path.join(dir, name)); } catch { return null; } };
  const installed = fs.existsSync(dir);
  return { installed, version: installed ? versionOf(read('TeamBuilder.toc')) : null, next: versionOf(files['TeamBuilder.toc']), same: Object.entries(files).every(([name, contents]) => read(name)?.equals(contents)) };
}

// The file for a release, made by scripts/release.mjs.
function pack({ version, electron, files }, privateKey) {
  const body = zlib.gzipSync(JSON.stringify({ version, electron, files }));
  return JSON.stringify({ data: body.toString('base64'), signature: crypto.sign(null, body, privateKey).toString('base64') });
}

module.exports = { compareAddon, find, install, markNew, pack, newer, RELEASES };
