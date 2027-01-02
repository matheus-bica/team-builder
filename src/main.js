const { app, BrowserWindow, clipboard, dialog, globalShortcut, ipcMain, Menu, nativeImage, net, safeStorage, screen, shell, Tray } = require('electron');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { parseMessage, parsePaste } = require('./message');
const { createTracker } = require('./tracker');
const { createWatcher } = require('./watcher');
const { createLogReader } = require('./gamelog');
const { createLookup, KEEP, DIFFICULTIES, findDungeon, sameDungeon, useDungeon } = require('./lookup');
const { bestRun, keyRecord, logOf, mergeRuns } = require('./record');
const { teamStats } = require('./teams');
const { indexRuns, playedWith } = require('./together');
const own = require('./own');
const updates = require('./update');
const textSize = require('./textsize');
const { version } = require('../package.json');
const NEWS = require('./news.json');
const { DEFAULTS, RAID_DEFAULTS, rank, matches, openRoles } = require('./rank');

const HOTKEY = 'CommandOrControl+Shift+L', MY_HOTKEY = 'CommandOrControl+Shift+Y';
const DEFAULT_WOW = process.platform === 'darwin'
  ? '/Applications/World of Warcraft/_retail_'
  : 'C:\\Program Files (x86)\\World of Warcraft\\_retail_';
const BUILT = fs.statSync(__filename).mtimeMs; // when this version was made
const RETRY_AFTER = 20_000, MAX_RETRIES = 3, MINUTE = 60_000;

if (!app.requestSingleInstanceLock()) app.exit(); // the running one shows its window
if (process.platform === 'win32' && Number(os.release().split('.')[2]) < 22000) { // the first Windows 11 build
  dialog.showErrorBox('Team Builder', 'Team Builder needs Windows 11 or newer.');
  app.exit(1);
}

// The data folder and the Mac keychain entry use productName from package.json. It keeps the first name, because
// changing it would make the saved Warcraft Logs key unreadable. Everything people see says Team Builder.
const settingsFile = path.join(app.getPath('userData'), 'settings.json');
let settings = {};
try { settings = JSON.parse(fs.readFileSync(settingsFile, 'utf8')); } catch { /* first start */ }
function save(changes) {
  Object.assign(settings, changes);
  try {
    fs.writeFileSync(`${settingsFile}.tmp`, JSON.stringify(settings, null, 2));
    fs.renameSync(`${settingsFile}.tmp`, settingsFile);
  } catch (e) { console.error(`Settings not saved: ${e.message}`); } // Windows can lock a file for a moment. Saved again within a minute
}
const wowDir = () => settings.wowDir ?? DEFAULT_WOW;

function credentials() {
  return { id: settings.wclId, secret: safeStorage.decryptString(Buffer.from(settings.wclSecret, 'base64')) };
}

const tracker = createTracker();
// no-store: Refresh must reach the sites, not a copy the browser engine kept.
const answersFile = path.join(app.getPath('userData'), 'answers.json');
const lookup = createLookup({ fetch: (url, options) => net.fetch(url, { ...options, cache: 'no-store' }), credentials, saved: own.readAnswers(answersFile) });
let answersTimer = null;
function saveAnswers() {
  clearTimeout(answersTimer);
  answersTimer = null;
  try { own.writeAnswers(answersFile, lookup.answers()); } catch { /* only costs points */ }
}
const results = new Map(); // player key -> { rio, wcl, logs }, each { status, data?, message? }
const SETTLED = ['ok', 'none', 'hidden'];

// Your own characters are looked at again and again, so their answers are kept on disk.
// They are asked once, when the character is added, and then only when you press Refresh: logs cost 8 points per character.
const SEASON_MINUTES = 24 * 60;
const ownFile = path.join(app.getPath('userData'), 'own.json'), kept = own.read(ownFile);
let { dungeons, raids, at: seasonAt } = kept.season, ownTimer = null;
for (const [key, entry] of kept.own) if (settings.characters?.some((c) => key === `me ${c.key}`)) results.set(key, entry);
function saveOwn() {
  clearTimeout(ownTimer);
  ownTimer = null;
  try { own.write(ownFile, own.pack(results, { dungeons, raids, at: seasonAt })); } catch { /* only costs a new lookup */ }
}
const missing = (key, part) => !SETTLED.includes(results.get(key)?.[part]?.status);
// Reapplied or logged in as another role: the old parses are for the wrong thing.
function forgetOtherRole(key, role) {
  const entry = results.get(key);
  if (!entry || entry.role === role) return;
  if (key.startsWith('me ')) { // your own logs are paid for: healing and damage only change places
    if ((entry.role === 'HEALER') !== (role === 'HEALER')) [entry.logs, entry['alt logs']] = [entry['alt logs'], entry.logs];
    entry.role = role;
    return;
  }
  for (const part of Object.keys(entry)) if (part !== 'rio') delete entry[part];
  entry.role = role;
}

let selected = null, jump = null, notice = null;
const NO_FILTER = { roles: [], classes: [] };
let filter = NO_FILTER, keyLevel = null; // keyLevel: set by hand, only for when WoW does not tell it
let win, tick, hiddenByUser = false, wanted = false; // wanted: opened by hand, so it stays when the listing closes
const justUpdated = settings.addonNews !== undefined || Boolean(settings.version && settings.version !== version); // by its own update, or by a full download
let panel = justUpdated ? 'update' : null; // what is open to the right of the list: 'player', 'me', 'settings', 'update', 'versions' or nothing

// ---- what the window shows

let unread = []; // times something from WoW could not be read
let setup = settings.addonNews ?? ''; // what the last setup step answered
save({ addonNews: undefined, ...(settings.version !== version && { version, updatedFrom: settings.version }) }); // also after a full download
const news = updates.markNew(NEWS, settings.updatedFrom);
const ADDON = path.join(__dirname, '..', 'addon', 'TeamBuilder'), addonDir = () => path.join(wowDir(), 'Interface', 'AddOns', 'TeamBuilder');
// The app and the addon share one message format, so they are always updated together.
function addonState() {
  const inUpdate = Object.entries(update?.files ?? {}).filter(([name]) => name.startsWith('addon/TeamBuilder/')).map(([name, contents]) => [path.basename(name), Buffer.from(contents, 'base64')]);
  const files = Object.fromEntries(inUpdate.length ? inUpdate : fs.readdirSync(ADDON).map((name) => [name, fs.readFileSync(path.join(ADDON, name))]));
  return { ...updates.compareAddon(addonDir(), files), folder: fs.existsSync(wowDir()), dir: addonDir(), note: setup };
}
// step: the button that solves it, as [call, text].
function status(addon) {
  if (!fs.existsSync(wowDir())) return { level: 'warn', text: 'Where is WoW installed?', hint: setup || 'Choose your World of Warcraft folder, so the addon can go in there.', step: ['pickFolder', 'Choose folder'] };
  if (!tracker.current.kind) {
    if (!addon.installed) return { level: 'warn', text: 'Add the addon to WoW', hint: setup || 'It sends your applicants to this app. One click puts it in your game folder.', step: ['installAddon', 'Install addon'] };
    if (!addon.same && !update) return { level: 'warn', text: 'Update the addon', hint: setup || 'The addon in your game folder is not the one that belongs to this app.', step: ['installAddon', 'Update addon'] };
    if (setup) return { level: 'idle', text: 'Addon installed', hint: 'Restart WoW if it is running, then list your key in the Group Finder.' };
  }
  // Your own screenshots land here too, but not three in a minute without anything from the addon.
  if (unread.filter((at) => Date.now() - at < MINUTE).length > 2) return { level: 'error', text: 'The app cannot read what WoW sends. Type /tb pictures in the game to send it another way.' };
  if (dungeonUnknown() && seasonTimer) return { level: 'error', text: 'Raider.IO did not answer. Logs follow when it does.' };
  return tracker.status(Date.now());
}

// Raid logs are off for now: they cost 5 points per applicant instead of 1. Names, scores and boss kills cost
// nothing and still show. Before turning this on, Refresh should renew raid logs sooner than KEEP.
const RAIDS = false;
const raidShown = (found, part) => (RAIDS ? found[part] : { status: 'off' });

// The raid you listed, or null for a dungeon.
function listedRaid() {
  const { activity, difficulty } = tracker.current, level = DIFFICULTIES[difficulty];
  const name = level && findDungeon(activity, raids.map((r) => r.name));
  return name ? { ...raids.find((r) => r.name === name), difficulty: level } : null;
}
const listedDungeon = () => (listedRaid() ? null : findDungeon(tracker.current.activity, dungeons.map((d) => d.name)));
const weights = () => ({ ...DEFAULTS, ...settings.weights });
const raidWeights = () => ({ ...RAID_DEFAULTS, ...settings.raidWeights });
const raidPart = (raid) => `raid ${raid.slug} ${raid.difficulty.id}`;

// The window gets the merged history, not the raw lists it was made from. That keeps their memory small.
const without = (part, ...fields) => (part?.data ? { ...part, data: Object.fromEntries(Object.entries(part.data).filter(([name]) => !fields.includes(name))) } : part);
const slim = ({ rio, logs }) => ({ rio: without(rio, 'runs', 'progress'), logs: without(logs, 'runs') });

// ---- your own characters

const MAX_CHARACTERS = 12;
// Under a key of their own, apart from applicants.
const myCharacters = () => (settings.characters ?? []).map((c) => ({ ...c, key: `me ${c.key}`, group: 'ME', ilvl: 0, score: 0 }));
const myCharacter = () => myCharacters().find((c) => c.key === `me ${settings.me}`) ?? null;
const people = () => [...tracker.everyone, ...myCharacters()];

// Merging and comparing runs is only repeated when one of the answers changed.
const remembered = new Map();
function once(name, inputs, make) {
  const old = remembered.get(name);
  if (old && old.inputs.length === inputs.length && old.inputs.every((x, i) => x === inputs[i])) return old.value;
  const value = make();
  remembered.set(name, { inputs, value });
  return value;
}
function historyOf(key) {
  const { rio, logs } = results.get(key) ?? {};
  return once(`history ${key}`, [rio?.data, logs?.data], () => {
    const runs = mergeRuns(rio?.data?.runs ?? [], logs?.data?.runs ?? []);
    return { runs, shown: runs.map(({ id, url, log, ...run }) => run), record: keyRecord(runs) };
  });
}
// Their best timed key in each of these dungeons, with its log. late: finished it, but only over time.
function keysOf(player, names, history, logs) {
  const best = results.get(player.key)?.rio?.data?.best ?? [];
  return names.map((dungeon) => {
    const there = (r) => sameDungeon(r.dungeon, dungeon), limit = [...results.values()].flatMap((f) => f.rio?.data?.best ?? []).find(there)?.limit ?? null; // the same for everyone
    const runs = [dungeon === listedDungeon() ? player.gameBest : null, best.find(there), ...history.filter(there)].filter(Boolean); // the game is first to know a key, but not its time
    const run = bestRun(runs, limit, player.group === 'ME' ? null : withRole(player));
    return { dungeon, run, late: !run && runs.length > 0, log: logOf(run, (logs?.data?.list ?? []).filter(there)) };
  });
}
// What changes on screen when the switch shows the other parse.
function altOf(player, raid, names) {
  if (!viewOf(player).alt) return null;
  const { rio, 'alt logs': logs, ...found } = results.get(player.key) ?? {};
  const history = once(`history alt ${player.key}`, [rio?.data, logs?.data], () => mergeRuns(rio?.data?.runs ?? [], logs?.data?.runs ?? []).map(({ id, url, log, ...run }) => run));
  return { logs: without(logs, 'runs') ?? { status: 'loading' }, wcl: null, history, keys: keysOf(player, names, history, logs), raid: raid ? raidShown(found, `alt ${raidPart(raid)}`) : null };
}
function togetherWith(key) {
  const mine = myCharacters();
  if (key.startsWith('me ') || mine.some((c) => c.key === `me ${key}`)) return []; // yourself
  const runs = mine.map((c) => historyOf(c.key).runs);
  const index = once('my runs', runs, () => indexRuns(mine.map((c, i) => ({ name: c.name, runs: runs[i] }))));
  return once(`with ${key}`, [historyOf(key).runs, index], () => playedWith(historyOf(key).runs, index));
}

function saveCharacter(character, choose) {
  const others = (settings.characters ?? []).filter((c) => c.key !== character.key), old = settings.characters?.find((c) => c.key === character.key);
  const next = { ...old, ...character };
  if (JSON.stringify(next) !== JSON.stringify(old)) save({ characters: [...others, next].slice(-MAX_CHARACTERS) });
  if ((choose || !settings.me) && settings.me !== character.key) save({ me: character.key });
}

// ---- damage or healing
// The role decides: damage for tanks and DPS, healing for healers. The switch in the app shows the other
// one, kept in parts of its own ("alt logs"), so the ranking and the list always follow the role.
const views = new Map(); // player key -> true for healing
function viewOf(player) {
  const { role } = withRole(player), healing = views.get(player.key) ?? role === 'HEALER', alt = healing !== (role === 'HEALER');
  return { healing, alt, prefix: alt ? 'alt ' : '', as: { ...withRole(player), role: healing ? 'HEALER' : role === 'HEALER' ? 'DAMAGER' : role } };
}
async function loadAlt(key) {
  const player = current(key), raid = listedRaid(), region = tracker.current.region ?? settings.region ?? 'us';
  if (!player || !settings.wclSecret || tracker.current.kind === 'TEST') return;
  const { alt, as } = viewOf(player), slug = results.get(key)?.rio?.data?.slug;
  if (!alt) return;
  const parts = [['alt logs', () => loadLogs(as, 'alt logs')], ...(raid && RAIDS ? [[`alt ${raidPart(raid)}`, () => fill(key, `alt ${raidPart(raid)}`, () => raidLogs(as, region, slug, raid, raid.difficulty))]] : [])];
  await Promise.all(parts.filter(([part]) => !SETTLED.includes(results.get(key)?.[part]?.status)).map(([, load]) => load()));
}

let keyRange = { from: null, to: null }; // the key levels My parses looks at
const className = (name) => ({ DEATHKNIGHT: 'Death Knight', DEMONHUNTER: 'Demon Hunter' }[name] ?? name.charAt(0) + name.slice(1).toLowerCase());
function viewMine(player, show) {
  const found = results.get(player.key) ?? {}, { prefix } = viewOf(player), progress = found.rio?.data?.progress ?? {};
  const ages = [found.rio?.at, found[`${prefix}logs`]?.at].filter(Boolean);
  return {
    ...show(player),
    range: keyRange,
    record: once(`record ${player.key}`, [historyOf(player.key).runs, keyRange], () => keyRecord(historyOf(player.key).runs.filter((r) => r.level >= (keyRange.from ?? 0) && r.level <= (keyRange.to ?? Infinity)))),
    teams: once(`teams ${player.key}`, [found.teams?.data, keyRange, withRole(player).class], () => teamStats(found.teams?.data?.runs ?? [], className(withRole(player).class), keyRange)), teamsState: found.teams?.busy ? 'loading' : found.teams?.status,
    minutesOld: ages.length ? Math.floor((Date.now() - Math.min(...ages)) / MINUTE) : null,
    raids: raids.filter((r) => RAIDS && r.current).sort((a, b) => b.bosses.length - a.bosses.length).map((r) => ({
      name: r.name, bosses: r.bosses,
      levels: Object.values(DIFFICULTIES).map((d) => ({ name: d.name, killed: progress[r.slug]?.[`${d.name.toLowerCase()}_bosses_killed`] ?? 0, found: found[prefix + raidPart({ ...r, difficulty: d })] })),
    })),
  };
}

function view() {
  const { players, team } = tracker.current, left = tracker.leftAt(Date.now(), panel === 'player' ? selected : null), raid = listedRaid(), here = listedDungeon();
  const show = (p) => {
    const found = results.get(p.key) ?? {}, rio = found.rio?.data;
    const done = raid && rio?.progress[raid.slug], { shown, record } = historyOf(p.key);
    const names = p.key !== selected ? [here].filter(Boolean) : dungeons.length ? dungeons.map((d) => d.name) : (rio?.best ?? []).map((r) => r.dungeon), keys = keysOf(p, names, shown, found.logs);
    return {
      ...found, ...slim(found), ...withRole(p), inGroup: players.filter((o) => o.group === p.group).length,
      keys, bestHere: keys.find((k) => k.dungeon === here)?.run ?? null,
      parseHere: here ? found.wcl?.data?.list.find((r) => sameDungeon(r.dungeon, here))?.percent ?? null : null,
      raid: raid ? raidShown(found, raidPart(raid)) : null,
      progress: done ? { killed: done[`${raid.difficulty.name.toLowerCase()}_bosses_killed`], total: done.total_bosses, best: done.summary } : null,
      healing: viewOf(p).healing, alt: p.key === selected || p.group === 'ME' ? altOf(p, raid, names) : null,
      history: shown, record, together: togetherWith(p.key),
    };
  };
  const detected = tracker.current.keyLevel, target = here ? detected ?? keyLevel ?? null : null; // a listing cannot change its level, so what WoW says goes first
  const list = players.map(show), passed = new Set(list.filter((p) => matches(p, filter)).map((p) => p.group));
  const open = raid ? null : openRoles(team.length ? team : [tracker.current.me ?? {}]);
  const ranked = (all) => { const ranks = rank(all, { here, target, raid, weights: raid ? raidWeights() : weights() }); return all.map((p) => ({ ...p, rank: ranks.get(p.key) })); };
  const my = panel === 'me' || selected?.startsWith('me ') ? myCharacter() : null; // costs nothing while it is closed
  const addon = addonState();
  return {
    me: my ? viewMine(my, (p) => ({ ...ranked([show(p)])[0] })) : null,
    characters: (settings.characters ?? []).map((c) => ({ key: c.key, name: c.name, realm: c.realm, class: c.class, current: c.key === settings.me })),
    target, keyKnown: Boolean(detected), filter, status: status(addon), panel, open, region: tracker.current.region ?? settings.region ?? 'us', dungeon: here, dungeons, raid, selected, jump, notice,
    hotkey: process.platform === 'darwin' ? '⌘⇧L' : 'Ctrl+Shift+L',
    update: update && { version: update.version, download: !update.files }, updateNote, addon, justUpdated, news: panel === 'update' || panel === 'versions' ? news : null, version,
    textSize: { chosen: chosenSize(), now: win.webContents.getZoomFactor(), sizes: sizes() },
    settings: { built: BUILT, wowDir: wowDir(), hasKey: Boolean(settings.wclSecret), raids: RAIDS, wclId: settings.wclId ?? '', weights: weights(), raidWeights: raidWeights(), used: lookup.used(), logsBack: lookup.logsBack(), normalWindow: normalWindow() },
    // People who applied together are accepted together, so one match keeps the whole group.
    players: ranked(list.map((p) => ({ ...p, passes: passed.has(p.group) }))),
    left: ranked(left.map(show)).filter((p) => matches(p, filter)),
  };
}

let lastSent = '', sending = null;
// Many answers arrive at once, so the window is updated at most ten times a second.
function push() { sending ??= setTimeout(send, 100); }
function send() {
  sending = null;
  if (win.isDestroyed()) return; // the app is quitting
  const state = view(), json = JSON.stringify(state);
  if (json === lastSent) return;
  lastSent = json;
  win.webContents.send('state', state);
}

// ---- lookups

async function fill(key, part, load, tries = 0) {
  const entry = results.get(key) ?? {}, old = entry[part], keep = SETTLED.includes(old?.status);
  results.set(key, entry);
  if ((old?.status === 'loading' || old?.busy) && !tries) return;
  entry[part] = keep ? { ...old, busy: true } : { status: 'loading' }; // a refresh keeps the old answer on screen
  push();
  try {
    const data = await load();
    entry[part] = { ...(data?.hidden ? { status: 'hidden' } : data ? { status: 'ok', data } : { status: 'none' }), at: Date.now() };
    if (key.startsWith('me ')) ownTimer ??= setTimeout(saveOwn, 2000);
    if (part !== 'rio') answersTimer ??= setTimeout(saveAnswers, 10_000);
  } catch (e) {
    entry[part] = keep ? { ...old, stale: e.message } : { status: 'error', message: e.message };
    if (tries < MAX_RETRIES || e.until) {
      setTimeout(() => {
        if (entry[part]?.status === 'error' && people().some((p) => p.key === key)) fill(key, part, load, tries + 1);
      }, e.until ? e.until - Date.now() + 1000 : RETRY_AFTER); // at the limit, wait until the points are back
    }
  }
  push();
}

// Pasted names come without a role, so use what Raider.IO knows. The role decides which parse is shown.
const withRole = (player) => {
  const known = results.get(player.key)?.rio?.data;
  return { ...player, role: player.role || known?.role || '', class: player.class || known?.class || '' };
};

async function lookUp(player, again = false) {
  const region = tracker.current.region ?? settings.region ?? 'us', { key } = player;
  const before = results.get(key)?.rio;
  if (before?.status === 'loading' || before?.busy) return;
  if (again || !SETTLED.includes(results.get(key)?.rio?.status)) await fill(key, 'rio', () => lookup.profile(player, region));
  const found = results.get(key);
  if (!settings.wclSecret || !found) return;
  const { role } = withRole(player), slug = found.rio?.data?.slug;
  forgetOtherRole(key, role);
  const raid = listedRaid(), here = listedDungeon() ?? found.here; // without a listing what is known stays, asking for all dungeons costs 8 points
  if (dungeonUnknown()) return;
  useDungeon(found, here);
  if (again && key !== selected) delete found.opened; // only renew what you look at
  if (raid && !RAIDS) return;
  const [part, load] = raid
    ? [raidPart(raid), () => raidLogs(withRole(player), region, slug, raid, raid.difficulty)]
    : ['wcl', () => lookup.parses(withRole(player), region, slug, here)];
  if (again || !SETTLED.includes(found[part]?.status)) await fill(key, part, load);
  if (!raid && (again || !SETTLED.includes(found.logs?.status))) await loadLogs(withRole(player));
}

// Raid parses cost 5 points, so not when Raider.IO knows there is no kill at that difficulty.
function raidLogs(player, region, slug, raid, difficulty) {
  const done = results.get(player.key)?.rio?.data?.progress?.[raid.slug];
  return done?.[`${difficulty.name.toLowerCase()}_bosses_killed`] === 0 ? null : lookup.raidParses(player, region, slug, raid, difficulty);
}

// Logged runs: key levels of the parses, older runs and the detail screen. The list only needs the listed
// dungeon, which costs 1 point. Each other dungeon costs 1 more, when you press Load.
async function loadLogs(player, part = 'logs') {
  if (dungeonUnknown()) return;
  const { key } = player, region = tracker.current.region ?? settings.region ?? 'us', found = results.get(key);
  const wanted = () => (found.here ? [found.here, ...(found.opened ?? [])] : null);
  let asked;
  do { // a dungeon asked for while this was loading comes next
    asked = found.opened?.size;
    await fill(key, part, () => lookup.logs(player, region, found.rio?.data?.slug, wanted()));
  } while (found.opened?.size > (asked ?? 0));
}

// Who you played with. Raider.IO only lists your best and latest runs, so every run found stays saved and the list grows during the season.
function loadTeams(c) {
  const runs = results.get(c.key)?.rio?.data?.runs ?? [];
  if (!runs.length) return null;
  return fill(c.key, 'teams', async () => {
    const saved = results.get(c.key).teams?.data?.runs ?? [], known = new Set(saved.map((r) => r.id)), fresh = runs.filter((r) => r.id && !known.has(r.id)), found = [];
    for (let i = 0; i < fresh.length; i += 4) {
      found.push(...await Promise.all(fresh.slice(i, i + 4).map(async (r) => {
        const details = await lookup.teammates(c, r).catch(() => null); // asked again with the next refresh
        return details && { id: r.id, level: r.level, timed: r.timed, spec: r.spec, start: r.start, ...details };
      })));
    }
    const all = [...saved, ...found.filter(Boolean)].sort((a, b) => b.start - a.start);
    if (!all.length) throw new Error('Raider.IO did not answer');
    return { runs: all.filter((r) => r.season === all[0].season) };
  });
}

// The runs of all your characters, to find keys you did with an applicant.
async function loadMyRuns() {
  const region = tracker.current.region ?? settings.region ?? 'us';
  for (const c of myCharacters()) {
    if (missing(c.key, 'rio')) await fill(c.key, 'rio', () => lookup.profile(c, region));
    forgetOtherRole(c.key, withRole(c).role);
    if (missing(c.key, 'teams')) await loadTeams(c);
    if (settings.wclSecret && missing(c.key, 'logs')) await fill(c.key, 'logs', () => lookup.logs(withRole(c), region, results.get(c.key)?.rio?.data?.slug));
  }
}

// Applicants can come back after another key.
const isOld = (key) => { const found = results.get(key), at = found?.wcl?.at ?? found?.rio?.at; return Boolean(at) && Date.now() - at > KEEP; };

async function lookUpAll() {
  await loadSeason();
  loadMyRuns();
  const { players } = tracker.current;
  for (const player of tracker.everyone) lookUp(player, players.includes(player) && isOld(player.key)); // no points for renewing people who left
}

// Runs only while "My parses" is open.
async function lookUpMe(again = false) {
  await loadSeason();
  const player = myCharacter(), region = tracker.current.region ?? settings.region ?? 'us';
  if (!player) return;
  const { key } = player, needed = (part) => again || missing(key, part);
  if (again) lookup.refresh(key, 0); // asked for by name, so also logs of a minute ago
  if (needed('rio')) await fill(key, 'rio', () => lookup.profile(player, region));
  forgetOtherRole(key, withRole(player).role);
  if (needed('teams')) loadTeams(player);
  if (!settings.wclSecret) return;
  const { prefix, as: me } = viewOf(player), slug = results.get(key)?.rio?.data?.slug;
  const parts = [[`${prefix}logs`, () => lookup.logs(me, region, slug)],
    ...raids.filter((r) => RAIDS && r.current).flatMap((r) => Object.values(DIFFICULTIES).map((d) => [prefix + raidPart({ ...r, difficulty: d }), () => raidLogs(me, region, slug, r, d)]))];
  await Promise.all(parts.filter(([part]) => needed(part)).map(([part, load]) => fill(key, part, load)));
}

// Names of this season's dungeons and raids. Asked again with the next list when it fails.
async function loadSeason() {
  if (dungeons.length && raids.length && Date.now() - seasonAt < SEASON_MINUTES * MINUTE) return;
  try { [dungeons, raids] = await Promise.all([lookup.dungeons(), lookup.raids()]); seasonAt = Date.now(); push(); }
  catch { seasonTimer ??= setTimeout(() => { seasonTimer = null; if (dungeonUnknown()) lookUpAll(); }, RETRY_AFTER); }
}
let seasonTimer = null;
// Something is listed, but the names of the dungeons are not there yet, as on the first start. Logs wait, or all dungeons would load.
const dungeonUnknown = () => Boolean(tracker.current.activity) && !dungeons.length;

// ---- list changes

function onText(text) {
  unread = [];
  const message = parseMessage(text);
  const known = new Set(tracker.current.players.map((p) => p.key));
  if (message.region && message.region !== settings.region) save({ region: message.region });
  if (message.me) saveCharacter(message.me, message.kind === 'ME');
  if (message.kind === 'ME') { // you logged in, the applicant list stays as it is
    if (panel === 'me') lookUpMe();
    return push();
  }
  if (app.isPackaged && message.kind === 'LISTED' && (tracker.current.kind !== 'LISTED' || message.activity !== tracker.current.activity)) checkUpdate(); // a new key, not the same one sent again
  tracker.apply(message, Date.now());
  if (panel === 'player' && !current(selected)) setPanel(null); // they joined your group, so they are no longer listed
  if (message.kind === 'CLOSED') {
    hiddenByUser = false;
    filter = NO_FILTER; // a forgotten filter must not hide people in the next group
    keyLevel = null;
    // the lookup cache still holds recent answers
    for (const key of results.keys()) if (!key.startsWith('me ')) { results.delete(key); remembered.delete(`history ${key}`); remembered.delete(`with ${key}`); remembered.delete(`history alt ${key}`); views.delete(key); }
    if (panel === 'player' && !current(selected)) setPanel(null);
    if (!wanted && !panel) hide();
  } else if (!hiddenByUser && message.players.some((p) => !known.has(p.key))) { mineOnly = false; show(); }
  if (message.kind !== 'TEST') lookUpAll(); // skips everything already known
  push();
}

const onUnread = () => { unread = [...unread.slice(-9), Date.now()]; push(); };
function watch() {
  // Leftovers from while the app was closed are newer than lastActive, so they get cleaned up too.
  const readLog = createLogReader({ file: path.join(wowDir(), 'Logs', 'General.log'), onText, onUnread });
  const readPictures = createWatcher({
    dir: path.join(wowDir(), 'Screenshots'), since: settings.lastActive ?? Date.now(), onText, onUnread,
    load(file) {
      const full = nativeImage.createFromPath(file), size = full.getSize();
      const width = Math.min(size.width, 1100), height = Math.min(size.height, 1600); // the code is always in this corner
      return { bitmap: full.crop({ x: 0, y: 0, width, height }).toBitmap(), width, height };
    },
  });
  tick = () => { readLog(); readPictures(); };
}

// ---- the window
// One window that floats above the game. It shows the list, until a player or a tab opens on its right side. It keeps its size and place.

const SIZE = { minWidth: textSize.LEAST.width, minHeight: textSize.LEAST.height };
const normalWindow = () => process.platform === 'win32' && settings.normalWindow === true;
let mineOnly = false; // mineOnly: the shortcut opened it just for My parses

// Moved and shrunk until it fits on the screen it is on.
function fit(bounds) {
  const { workArea: area } = screen.getDisplayMatching(bounds), width = Math.min(bounds.width, area.width), height = Math.min(bounds.height, area.height);
  const within = (at, from, room) => Math.round(Math.max(from, Math.min(at, from + room)));
  return { x: within(bounds.x, area.x, area.width - width), y: within(bounds.y, area.y, area.height - height), width, height };
}

// The text size chosen in Settings, or 'auto'. It belongs to the window in which it was chosen: textBase.
const chosenSize = () => settings.textSize ?? 'auto';
const sizes = () => textSize.sizesFor(screen.getDisplayMatching(win.getBounds()).workArea);
function applyZoom() {
  const zoom = textSize.zoomFor(win.getBounds(), chosenSize(), settings.textBase);
  if (Math.abs(win.webContents.getZoomFactor() - zoom) > 0.001) { win.webContents.setZoomFactor(zoom); push(); }
}

function createWindow() {
  const saved = settings.overlayBounds && { ...settings.overlayBounds, ...settings.wideSize }; // wideSize: from when the list was smaller
  win = new BrowserWindow({
    ...SIZE, ...textSize.firstWindow(screen.getPrimaryDisplay().workArea), ...(saved && fit({ ...saved, width: Math.max(SIZE.minWidth, saved.width), height: Math.max(SIZE.minHeight, saved.height) })),
    title: 'Team Builder', show: false, frame: false, alwaysOnTop: !normalWindow(), fullscreenable: false, backgroundColor: '#1a1816',
    webPreferences: { preload: path.join(__dirname, 'preload.js') },
    ...(process.platform === 'darwin' ? { type: 'panel' } : {}), // a panel takes clicks without pulling WoW out of focus
  });
  if (typeof settings.textSize === 'number' && !settings.textBase) save({ textBase: { width: win.getBounds().width, height: win.getBounds().height } }); // chosen in 1.7.0
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true, skipTransformProcessType: true });
  const remember = () => save({ overlayBounds: win.getNormalBounds(), wideSize: undefined });
  win.on('moved', remember);
  win.on('resized', remember);
  win.on('resize', applyZoom);
  win.webContents.on('did-finish-load', applyZoom);
  win.webContents.on('before-input-event', (e, { type, key, control, meta, alt }) => { // as in a browser
    const by = { '+': 1, '=': 1, '-': -1, 0: 0 }[key];
    if (type !== 'keyDown' || alt || by === undefined || !(process.platform === 'darwin' ? meta : control)) return;
    e.preventDefault();
    handlers.setTextSize(by ? textSize.nextSize(sizes(), win.webContents.getZoomFactor(), by) : 'auto');
  });
  win.on('blur', () => { blurredAt = Date.now(); });
  win.on('focus', () => { hiddenByUser = false; raise(); }); // also a click on the taskbar
  win.on('close', (e) => { if (!quitting) { e.preventDefault(); handlers.hide(); } });
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.loadFile(path.join(__dirname, 'ui', 'app.html'));
}

const raise = () => { if (!normalWindow() && !win.isAlwaysOnTop()) win.setAlwaysOnTop(true, 'screen-saver'); };
function show(activate = false) {
  hiddenByUser = false;
  if (normalWindow() && !activate && onScreen()) return;
  if (normalWindow() && activate) {
    if (win.isMinimized()) win.restore();
    win.show();
    return;
  }
  if (!normalWindow()) win.setAlwaysOnTop(true, 'screen-saver');
  win.showInactive();
  if (win.isMinimized()) win.restore();
}
// Back to the list first, so that is what the next applicant brings up. A hidden window has no button in the Windows taskbar, a minimized one does.
function hide() {
  setPanel(null);
  if (process.platform !== 'win32') return win.hide();
  win.minimize();
  win.setSkipTaskbar(false); // asks Windows for the button again, in case it dropped it
}
// ---- updates

const UPDATE_MINUTES = 15; // also soon enough after a failed check or a computer that slept
let update = null, updateNote = ''; // update: { version, files }, files is null when the whole app must be downloaded
async function checkUpdate(byHand = false) {
  const before = update?.version;
  if (byHand) { updateNote = 'Checking…'; push(); }
  try {
    update = await updates.find({ fetch: (url, options) => net.fetch(url, { ...options, cache: 'no-store' }), version, electron: process.versions.electron });
    updateNote = update ? '' : 'You have the latest version.';
    if (update && (byHand || (!panel && tracker.current.kind !== 'LISTED' && update.version !== before))) setPanel('update'); // once by itself, and not over something you are reading or next to applicants
  } catch (e) { if (byHand) updateNote = `${e.message}. Try again later.`; }
  push();
}

// Next to the clock on Windows: a second way back, and the only place besides Settings to quit.
let tray = null, blurredAt = 0;
function createTray() {
  tray = new Tray(nativeImage.createFromPath(path.join(__dirname, '..', 'assets', 'icon.ico')));
  tray.setToolTip('Team Builder');
  // The click itself takes focus from a normal window, so one that just lost it was in front.
  tray.on('click', () => { if (normalWindow() && onScreen() && Date.now() - blurredAt < 500) handlers.hide(); else toggle(); });
  tray.setContextMenu(Menu.buildFromTemplate([{ label: 'Open Team Builder', click: openWindow }, { label: 'Quit', click: () => app.quit() }]));
}
const onScreen = () => win.isVisible() && !win.isMinimized();
const isInFront = () => onScreen() && (normalWindow() ? win.isFocused() : win.isAlwaysOnTop());
function openWindow() { show(true); wanted = true; }

function setPanel(next) {
  if (next === panel) return;
  panel = next;
  if (next === 'me') lookUpMe();
  if (next === 'settings') app.focus({ steal: true }); // typing and pasting
  if (!next) for (const c of myCharacters()) views.delete(c.key); // My parses starts with their role again
  send();
}

function toggle() {
  if (isInFront()) handlers.hide();
  else openWindow();
}
function toggleMine() {
  if (isInFront() && panel === 'me') { if (mineOnly) handlers.hide(); else setPanel(null); return; }
  mineOnly = !onScreen();
  setPanel('me');
  show(true);
}

// ---- requests from the window

const current = (key) => people().find((p) => p.key === key);
const CLIENT_ID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const handlers = {
  state: view,
  hide() { hide(); hiddenByUser = true; wanted = false; },
  // A tab opens its part of the window. The open tab, or null, goes back to only the list.
  openPanel(name) {
    if (name === 'player' && !current(selected)) return;
    if (name === null || ['player', 'me', 'settings', 'update', 'versions'].includes(name)) setPanel(name === panel ? null : name);
  },
  setView(key, healing) {
    if (!current(key)) return;
    views.set(key, Boolean(healing));
    if (key.startsWith('me ')) lookUpMe();
    else loadAlt(key);
    push();
  },
  setMine(key) {
    if (key && settings.characters?.some((c) => c.key === key)) save({ me: key });
    lookUpMe();
    push();
  },
  addCharacter(text) {
    const [character] = parsePaste(String(text));
    if (!character) return false;
    saveCharacter({ key: character.key, name: character.name, realm: character.realm }, true);
    lookUpMe().then(() => loadMyRuns());
    push();
    return true;
  },
  removeCharacter() {
    const left = (settings.characters ?? []).filter((c) => c.key !== settings.me);
    results.delete(`me ${settings.me}`);
    save({ characters: left, me: left.at(-1)?.key ?? null });
    saveOwn();
    lookUpMe();
    push();
  },
  select(key, dungeon) {
    if (!current(key)) return;
    selected = key;
    jump = dungeon ? { dungeon, at: Date.now() } : null;
    setPanel('player');
    handlers.logs(key);
    push();
  },
  // Without names only what is missing from the list, for example after an error.
  logs(key, names) {
    const player = current(key), entry = results.get(key);
    if (!player || !entry || !settings.wclSecret || tracker.current.kind === 'TEST') return;
    const { as, prefix } = viewOf(player), part = `${prefix}logs`, status = entry[part]?.status;
    if (status === 'hidden' || (!names && (SETTLED.includes(status) || status === 'loading'))) return;
    if (names) entry.opened = new Set([...(entry.opened ?? []), ...names.map(String)]);
    loadLogs(as, part);
  },
  // Name-Realm the way /w wants it.
  copyName(key) { const player = current(key); if (player) clipboard.writeText(`${player.name}-${player.realm.replace(/ /g, '')}`); },
  refreshMe() { lookUpMe(true); },
  // Asked for by name, so also logs of a minute ago are renewed.
  async refreshPlayer(key) {
    const player = current(key), entry = results.get(key);
    if (!player || !entry || tracker.current.kind === 'TEST') return;
    lookup.refresh(key, 0);
    for (const part of Object.keys(entry)) if (part.startsWith('alt ')) delete entry[part];
    await lookUp(player, true);
    loadAlt(key);
  },
  setFilter({ roles, classes }) { filter = { roles: roles.map(String), classes: classes.map(String) }; push(); },
  // Without a part, all go back to the defaults.
  setWeight(kind, part, value) {
    if (!part) save({ weights: {}, raidWeights: {} });
    else if (part in DEFAULTS && [0, 1, 2, 4].includes(value)) save(kind === 'raidWeights' ? { raidWeights: { ...raidWeights(), [part]: value } } : { weights: { ...weights(), [part]: value } });
    push();
  },
  setTextSize(size) {
    if (size !== 'auto' && !sizes().includes(size)) return;
    if (size !== 'auto') { const now = win.getBounds(); win.setBounds(fit({ ...now, ...textSize.windowFor(now, size) })); }
    const { width, height } = win.getBounds();
    save({ textSize: size, textBase: { width, height }, overlayBounds: win.getNormalBounds() });
    applyZoom();
    push();
  },
  setKeyRange(from, to) { [from, to] = [from, to].map((n) => Math.round(Number(n)) || null); keyRange = from && to && from > to ? { from: to, to: from } : { from, to }; push(); },
  setNormalWindow(enabled) {
    if (process.platform !== 'win32' || typeof enabled !== 'boolean') return;
    save({ normalWindow: enabled });
    if (enabled) win.setAlwaysOnTop(false);
    else raise();
    push();
  },
  setKey(level) { keyLevel = Math.max(2, Math.min(40, Math.round(Number(level)) || 2)); push(); },
  clearLeft() { tracker.clearLeft(); push(); },
  paste(text) {
    const players = parsePaste(String(text));
    notice = players.length ? null : 'No names found. Paste one Name-Realm per line.';
    if (players.length) { tracker.paste(players, Date.now()); lookUpAll(); setPanel(null); }
    push();
  },
  // Returns whether it was saved. The notice says why not.
  saveKey(id, secret) {
    [id, secret] = [id, secret].map((s) => String(s).trim());
    const wrong = !id || !secret ? 'Fill in both the client ID and the client secret.' : CLIENT_ID.test(secret) ? 'That secret looks like a client ID. Paste the other code there.' : null;
    let saved = false;
    if (wrong) notice = wrong;
    else if (!safeStorage.isEncryptionAvailable()) notice = 'This computer cannot store the key safely, so it was not saved.';
    else {
      save({ wclId: id, wclSecret: safeStorage.encryptString(secret).toString('base64') });
      notice = 'Key saved. Press Test key to check it.';
      saved = true;
      lookup.forget();
      saveAnswers();
      for (const entry of results.values()) for (const part of Object.keys(entry)) if (!['rio', 'teams'].includes(part)) delete entry[part];
      if (panel === 'me') lookUpMe();
      if (tracker.current.kind !== 'TEST') lookUpAll();
    }
    push();
    return saved;
  },
  async testKey() {
    if (!settings.wclSecret) return;
    notice = 'Testing…';
    push();
    try { notice = `The key works. ${Math.round(100 * await lookup.check())}% of this hour’s allowance used.`; }
    catch (e) { notice = `The test failed. ${e.message}.${/rejected/.test(e.message) ? ' Paste the client ID and the client secret again.' : ''}`; }
    push();
  },
  async pickFolder() {
    const { filePaths: [picked] } = await dialog.showOpenDialog(win, { properties: ['openDirectory'], title: 'Choose your World of Warcraft folder', message: 'Choose your World of Warcraft folder' });
    if (!picked) return '';
    const dir = [path.join(picked, '_retail_'), picked, path.dirname(picked)].find((d) => path.basename(d) === '_retail_' && fs.existsSync(d));
    setup = dir ? '' : 'That is not the World of Warcraft folder: there is no _retail_ folder in it.';
    if (dir) { save({ wowDir: dir }); watch(); }
    push();
    return setup;
  },
  // Both return what to tell the user.
  installAddon() {
    if (!fs.existsSync(wowDir())) return 'Choose your WoW folder first.';
    setup = 'Installed. Restart WoW if it is running.';
    try {
      fs.cpSync(ADDON, addonDir(), { recursive: true });
      fs.rmSync(path.join(wowDir(), 'Interface', 'AddOns', 'GroupLookup'), { recursive: true, force: true }); // the addon's first name, both would run
    }
    catch (e) { setup = `Could not copy the addon: ${e.message}`; }
    push();
    return setup;
  },
  quit() { app.quit(); },
  // Looks for a new version, or installs the one it found.
  update() {
    if (!update) return void checkUpdate(true);
    if (!update.files) return void shell.openExternal(updates.RELEASES);
    try { updates.install(path.join(__dirname, '..'), update.files); }
    catch (e) { updateNote = `Could not replace the files: ${e.message}`; return push(); }
    if (fs.existsSync(addonDir())) handlers.installAddon();
    save({ addonNews: setup, version }); // said after the restart
    app.relaunch();
    app.quit();
  },
  open(url) {
    const { protocol, hostname } = new URL(url);
    if (protocol === 'https:' && /(^|\.)(raider\.io|raiderio\.com|warcraftlogs\.com)$/.test(hostname)) {
      win.setAlwaysOnTop(false); // or it would cover the page. The next click on it, or the shortcut, puts it back on top
      shell.openExternal(url);
    }
  },
};
for (const [name, handle] of Object.entries(handlers)) ipcMain.handle(name, (_event, ...args) => handle(...args));

app.on('second-instance', () => show(true));
app.on('activate', () => show(true));
let quitting = false;
app.on('before-quit', () => { quitting = true; });
app.on('will-quit', () => { globalShortcut.unregisterAll(); if (ownTimer) saveOwn(); if (answersTimer) saveAnswers(); if (tick) save({ lastActive: Date.now() }); });

app.whenReady().then(() => {
  createWindow();
  if (process.platform === 'win32') createTray();
  if (!settings.wclSecret && !panel) setPanel('settings'); // the one thing to set up
  win.once('ready-to-show', () => show(true));
  if (!globalShortcut.register(HOTKEY, toggle)) notice = 'The show and hide shortcut is taken by another app.';
  globalShortcut.register(MY_HOTKEY, toggleMine); // the tab also works when the shortcut is taken
  watch();
  save({ lastActive: Date.now() });
  if (app.isPackaged) { checkUpdate(); setInterval(() => checkUpdate(), UPDATE_MINUTES * MINUTE); }
  setInterval(() => tick(), 300);
  setInterval(push, 1000); // the status text counts seconds
  setInterval(() => save({ lastActive: Date.now() }), MINUTE);
});
