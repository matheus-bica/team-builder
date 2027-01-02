// The real app on a new Windows computer (pretended), while Raider.IO does not give the names of the dungeons at first. This file is both the test and the app it starts.
const DUNGEONS = ['Altar of Fangs', 'Murder Row', 'Voidscar Arena'];

if (process.versions.electron) {
  const electron = require('electron'), { app, net, safeStorage, BrowserWindow } = electron;
  const fs = require('node:fs'), path = require('node:path'), wow = path.join(process.env.TB_DATA, 'wow', '_retail_');
  app.setPath('userData', process.env.TB_DATA);
  fs.mkdirSync(wow, { recursive: true });
  let offline = true, keyWorks = true, asked = 0, onText;
  const json = (body) => new Response(JSON.stringify(body));
  net.fetch = async (url, options) => {
    if (url.includes('static-data')) {
      if (offline) throw new Error('offline');
      return json(url.includes('raiding') ? { raids: [{ name: 'A raid', slug: 'a', encounters: [] }] } : { seasons: [{ is_main_season: true, starts: { us: '2026-01-01' }, dungeons: DUNGEONS.map((name) => ({ name })) }] });
    }
    if (url.includes('characters/profile')) return json({ realm: 'Stormrage', profile_url: 'https://raiderio.com/characters/us/stormrage/Bob', class: 'Mage', active_spec_role: 'DPS' });
    if (url.endsWith('/token') && !keyWorks) return new Response('{}', { status: 401 });
    if (url.endsWith('/token')) return json({ access_token: 'x', expires_in: 999 });
    const { query } = JSON.parse(options.body);
    if (query.includes('worldData')) return json({ data: { rateLimitData: { limitPerHour: 1000, pointsSpentThisHour: 30, pointsResetIn: 900 }, worldData: { zones: [{ id: 5, name: 'Mythic+ Season 2', frozen: false, encounters: DUNGEONS.map((name, i) => ({ id: i + 1, name })) }] } } });
    const ids = [...query.matchAll(/\be(\d+):/g)].map(([, id]) => id);
    asked += ids.length;
    return json({ data: { characterData: { character: { hidden: false, ...Object.fromEntries(ids.map((id) => [`e${id}`, { ranks: [{ bracketData: 15, medal: 'gold', rankPercent: 50, amount: 1e6, report: { code: 'a', fightID: 1 } }] }])) } } } });
  };
  Object.assign(safeStorage, { isEncryptionAvailable: () => true, encryptString: (s) => Buffer.from(s), decryptString: (b) => b.toString() });
  let place = 'hidden';
  Object.assign(BrowserWindow.prototype, { showInactive() { place = 'shown'; }, minimize() { place = 'minimized'; }, setSkipTaskbar(skip) { if (!skip && place === 'minimized') place = 'taskbar'; }, hide() { place = 'hidden'; }, isMinimized: () => place === 'taskbar' });
  Object.defineProperty(process, 'platform', { value: 'win32' });
  require('node:os').release = () => '10.0.26100';
  require('../src/watcher').createWatcher = (options) => { onText = options.onText; return () => {}; };
  require('../src/main');
  const list = () => onText('LISTED\t1\t1\t0\t1\tMurder Row (Mythic Keystone)\t0\t1\t0\n1\tBob-Stormrage\tMAGE\tDAMAGER\t330\t3000\tFrost');
  const wait = (ms) => new Promise((done) => setTimeout(done, ms));
  app.whenReady().then(async () => {
    const [win] = BrowserWindow.getAllWindows(), js = (code) => win.webContents.executeJavaScript(code), until = async (code) => { for (let i = 0; i < 50 && !await js(code); i++) await wait(100); };
    await until('Boolean(window.api) && document.readyState === "complete"');
    // The folder is asked for first, then the addon goes in there.
    const waiting = async () => { await wait(150); return js('[document.querySelector(".waiting h2").textContent, document.querySelector("#step").hidden ? null : document.querySelector("#step").textContent].join()'); };
    const steps = [await waiting()], click = async (folder) => { electron.dialog.showOpenDialog = async () => ({ filePaths: [folder] }); await js('document.querySelector("#step").click()'); steps.push(await waiting()); };
    await click(process.env.TB_DATA);
    await click(path.dirname(wow));
    if (process.env.TB_SHOT) fs.writeFileSync(process.env.TB_SHOT, (await win.webContents.capturePage()).toPNG());
    await click();
    const addon = path.join(wow, 'Interface', 'AddOns', 'TeamBuilder', 'TeamBuilder.lua'), copied = fs.existsSync(addon);
    fs.appendFileSync(addon, '-- older');
    steps.push(await waiting().then(() => wait(1100)).then(waiting));
    await until('!document.querySelector("[data-part-of=settings]").hidden');
    const keyForm = await js(`['#wclid', '#wclsecret', '#savekey'].every((selector) => {
      const control = document.querySelector(selector);
      return control.getClientRects().length > 0 && control.closest('[data-part-of="settings"]')?.firstElementChild.id === 'keypart';
    })`);
    const saved = [await js('api.saveKey("id", "")'), await js('api.saveKey("id", "01234567-89ab-cdef-0123-456789abcdef")'), await js('api.saveKey("id", " secret ")')];
    const tested = [];
    for (const good of [false, true]) { keyWorks = good; await js('document.querySelector("#testkey").click()'); await wait(150); tested.push(await js('document.querySelector("#notice").textContent')); }
    if (process.env.TB_SHOT) fs.writeFileSync(`${process.env.TB_SHOT}.key.png`, (await win.webContents.capturePage()).toPNG());
    list();
    await wait(800);
    await js('api.select("bob-stormrage")');
    await wait(400);
    const before = asked;
    offline = false;
    list();
    await until('Boolean(document.querySelector("#load-all"))');
    const load = await js('document.querySelectorAll("button.load:not(#load-all)").length'), loadAll = await js('document.querySelector("#load-all")?.textContent ?? null');
    await js('api.openPanel(null)');
    onText('CLOSED\t2\t0\t0\t1\t');
    const closed = place;
    list();
    // The level of your own key comes from WoW. Only without it there is something to set.
    const key = async () => { await wait(300); return js('[document.querySelector(".status b").textContent, document.querySelector("#yourkey").hidden ? "nothing to set" : document.querySelector("#target").textContent].join()'); }, keys = [await key()];
    await js('document.querySelector("#higher").click()'); keys.push(await key());
    onText('LISTED\t3\t1\t0\t1\tMurder Row (Mythic Keystone)\t0\t1\t16\n1\tBob-Stormrage\tMAGE\tDAMAGER\t330\t3000\tFrost'); keys.push(await key());
    // The text size: chosen, refused when it does not exist, and with the window again.
    const size = async (value) => { await js(`api.setTextSize(${JSON.stringify(value)})`); await wait(300); return js('api.state().then((s) => [s.textSize.chosen, s.textSize.now, innerWidth >= 1029].join())'); }, sizes = [];
    win.setSize(1100, 780);
    for (const value of [1.25, 7]) sizes.push(await size(value));
    win.setSize(1546, 936); await wait(300); sizes.push(await js('api.state().then((s) => [s.textSize.chosen, s.textSize.now].join())'));
    win.setSize(1100, 780); await wait(300); sizes.push(await size('auto'));
    // Another role than they applied for stands out, on the key and on the parse, in the details and in the list.
    const builds = await js(`['Balance', 'Feral', 'Guardian', 'Restoration', null, 'late'].map((spec) => {
      const late = spec === 'late', log = spec && !late ? { level: 17, percent: 90, amount: 1e6, spec, date: 1 } : null, run = late ? null : { level: 17, timed: true, ms: 1500000, limit: 1800000, spec }, ok = { status: 'ok', data: { all: true, list: [], best: [], recent: [] } };
      const player = { key: 'x', name: 'X', realm: 'R', role: 'DAMAGER', class: 'DRUID', spec: 'Balance', group: 1, history: [], record: [], together: [], rio: ok, wcl: late ? { status: 'none' } : ok, logs: ok, bestHere: run, keys: [{ dungeon: 'A', run, late, log }], rank: { log, counts: null } };
      const state = { ...lastState, dungeon: 'A', dungeons: [{ name: 'A' }], players: [player], left: [], target: 17, settings: { hasKey: true } };
      const cells = [...row(player, state).querySelectorAll('.here:not(.slot), .parse'), ...[...dungeonTable(player, state.dungeons, state).querySelectorAll('.dungeon td')].filter((_, i) => i === 0 || i === 3)];
      return cells.map((c) => (c.querySelector('.swapped') ? '[' + c.querySelector('.role').ariaLabel + '] ' : '') + c.textContent.trim()).join(' | ');
    })`);
    // While the app quits, the window is gone before the clock stops. An error there opens a dialog that keeps the app running.
    let quit = 'clean';
    app.on('window-all-closed', () => {});
    process.once('uncaughtException', (e) => { quit = e.message; });
    win.destroy();
    await wait(1300);
    console.log(`RESULT ${JSON.stringify({ quit, builds, sizes, keys, steps, copied, keyForm, saved, tested, before, asked, loadAll, load, closed, again: place })}`);
    app.exit();
  }).catch((e) => { console.log(e); app.exit(1); });
} else {
  const test = require('node:test'), assert = require('node:assert/strict');
  const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), { execFile } = require('node:child_process');
  test('first start: only the listed dungeon is loaded, the others wait for Load, and the app stays in the Windows taskbar. The addon is offered first', { timeout: 40_000 }, async () => {
    const data = fs.mkdtempSync(path.join(os.tmpdir(), 'team-builder-'));
    try {
      const out = await new Promise((done) => execFile(require('electron'), [__filename], { env: { ...process.env, TB_DATA: data }, timeout: 30_000 }, (e, stdout, stderr) => done(stdout + (e ? stderr : ''))));
      assert.deepEqual(JSON.parse(/RESULT (.*)/.exec(out)?.[1] ?? JSON.stringify(out)), {
        quit: 'clean',
        builds: ['+17same level5:00 left | 90dmg at +17 | +17Balance | 1M (90)at +17 Balance', '+17same level5:00 left | 90dmg at +17 | +17Feral | 1M (90)at +17 Feral',
          '[Tank] +17as tanksame level5:00 left | [Tank] 90as tank | [Tank] +17Guardian | [Tank] 1M (90)at +17 as tank', '[Healer] +17as healersame level5:00 left | [Healer] 90as healer | [Healer] +17Restoration | [Healer] 1M (90)at +17 as healer',
          '+17same level5:00 left | no logat +17 | +17 | no logat +17', 'nonein time | no login time | none in time | no log'],
        steps: ['Where is WoW installed?,Choose folder', 'Where is WoW installed?,Choose folder', 'Add the addon to WoW,Install addon', 'Addon installed,', 'Update the addon,Update addon'], copied: true, keyForm: true, saved: [false, false, true],
        tested: ['The test failed. Warcraft Logs rejected the API key. Paste the client ID and the client secret again.', 'The key works. 3% of this hour’s allowance used.'],
        before: 0, asked: 1, loadAll: 'Load all (2 points)', load: 2, closed: 'taskbar', again: 'shown', sizes: ['1.25,1.25,true', '1.25,1.25,true', '1.25,1.5', 'auto,1,true'], keys: ['Murder Row,Set key', 'Murder Row,Key +15', 'Murder Row +16,nothing to set'] });
    } finally { fs.rmSync(data, { recursive: true, force: true }); }
  });
}
