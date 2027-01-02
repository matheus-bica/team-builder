// Makes the before and after picture of a change, always with the same made-up players: npm run pictures -- --mark ".departed"
//   --mark   CSS selector of what changed. It gets the red box, also in the old version when it exists there.
//   --do     JavaScript to run in the window first, for example "api.openPanel('settings')"
//   --from   the version before, the newest tag without it
//   --size   of the window, 1100x570 without it
// Runs the real app twice, without internet, WoW, your settings or your key. The pictures go to docs/pictures/next/.
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');

if (process.versions.electron) {
  const { app, net, safeStorage, globalShortcut, BrowserWindow } = require('electron');
  const { ROOT, DATA, OUT, SIZE, DO, MARK } = process.env, wow = path.join(DATA, 'wow', '_retail_');
  app.commandLine.appendSwitch('force-device-scale-factor', '2'); // the same sharpness on every screen
  app.commandLine.appendSwitch('force-color-profile', 'srgb');
  app.setPath('userData', DATA);
  fs.cpSync(path.join(ROOT, 'addon', 'TeamBuilder'), path.join(wow, 'Interface', 'AddOns', 'TeamBuilder'), { recursive: true });
  fs.writeFileSync(path.join(DATA, 'settings.json'), JSON.stringify({ wowDir: wow, wclId: 'x', wclSecret: 'eA==' }));

  // name: score, class, role on Raider.IO, best key, class and role in WoW, spec, the spec they played when it differs
  const PLAYERS = {
    Aldren: [3120, 'Mage', 'DPS', 17, 'DAMAGER', 'Frost'], Elowyn: [3080, 'Druid', 'DPS', 17, 'DAMAGER', 'Balance', 'Guardian'], Corvane: [3050, 'Warrior', 'TANK', 17, 'TANK', 'Protection', 'Fury'],
    Brisa: [2980, 'Priest', 'HEALING', 16, 'HEALER', 'Holy'], Dunmar: [2700, 'Rogue', 'DPS', 14, 'DAMAGER', 'Outlaw'], Fenwick: [2790, 'Hunter', 'DPS', 15, 'DAMAGER', 'Marksmanship'],
  };
  // Who has more than one log: level, parse, medal (none is over time). The first is the run that Raider.IO lists.
  const LOGS = { Aldren: [[17, 38, 'gold'], [17, 92, 'gold']], Brisa: [[16, 75, 'gold'], [18, 52, 'none']] };
  const DUNGEONS = ['Altar of Fangs', 'Murder Row', 'Voidscar Arena', 'Ruby Life Pools', 'Windrunner Spire', 'Skyreach', 'Pit of Saron', 'Seat of the Triumvirate'];
  const json = (body) => new Response(JSON.stringify(body)), nobody = () => new Response('{}', { status: 404 });
  net.fetch = async (url, options) => {
    if (url.includes('static-data')) return json(url.includes('raiding') ? { raids: [{ name: 'A raid', slug: 'a', encounters: [] }] } : { seasons: [{ is_main_season: true, starts: { us: '2026-01-01' }, dungeons: DUNGEONS.map((name) => ({ name })) }] });
    if (url.includes('characters/profile')) {
      const name = new URL(url).searchParams.get('name');
      if (!PLAYERS[name]) return nobody();
      const [score, cls, role, level, , spec, played = spec] = PLAYERS[name];
      return json({ realm: 'Stormrage', profile_url: `https://raiderio.com/characters/us/stormrage/${name}`, class: cls, active_spec_role: role,
        mythic_plus_scores_by_season: [{ scores: { all: score, tank: score, healer: score, dps: score } }, { scores: { all: score - 140 } }],
        mythic_plus_best_runs: DUNGEONS.map((dungeon, i) => ({ dungeon, spec: { name: played }, mythic_level: level - (i === 1 ? 0 : (i * name.length) % 4), num_keystone_upgrades: 1, clear_time_ms: 1_650_000, par_time_ms: 1_800_000, completed_at: `2026-12-2${i}T10:00:00Z`, score: 180, url: 'https://raider.io/x', keystone_run_id: name.length * 100 + i })) });
    }
    if (url.endsWith('/token')) return json({ access_token: 'x', expires_in: 999 });
    if (!options?.body) return nobody(); // also the pictures and updates on GitHub
    const { query } = JSON.parse(options.body);
    if (query.includes('worldData')) return json({ data: { rateLimitData: { limitPerHour: 1000, pointsSpentThisHour: 30, pointsResetIn: 900 }, worldData: { zones: [{ id: 5, name: 'Mythic+ Season 2', frozen: false, encounters: DUNGEONS.map((name, i) => ({ id: i + 1, name })) }] } } });
    const name = Object.keys(PLAYERS).find((name) => options.body.toLowerCase().includes(name.toLowerCase())) ?? 'Aldren', [score, , , best, , spec, played = spec] = PLAYERS[name];
    const ranks = (LOGS[name] ?? [[best, 40 + (score - 2700) / 8, 'gold']]).map(([level, parse, medal], i) => ({ bracketData: level, medal, rankPercent: parse, amount: score * 600, spec: played, duration: medal === 'none' ? 1_950_000 : 1_650_000, startTime: Date.parse(`2026-12-2${i + 1}T09:32:30Z`), report: { code: 'a', fightID: i + 1 } }));
    return json({ data: { characterData: { character: { hidden: false, ...Object.fromEntries([...query.matchAll(/\be(\d+):/g)].map(([, id]) => [`e${id}`, { ranks }])) } } } });
  };
  Object.assign(safeStorage, { isEncryptionAvailable: () => true, encryptString: (s) => Buffer.from(s), decryptString: (b) => b.toString() });
  globalShortcut.register = () => true; // your own Team Builder keeps the shortcut
  for (const name of ['show', 'showInactive']) BrowserWindow.prototype[name] = () => {}; // it stays out of sight, so nobody clicks in it
  let onText;
  require(path.join(ROOT, 'src', 'watcher.js')).createWatcher = (options) => { onText = options.onText; return () => {}; };
  require(path.join(ROOT, 'src', 'gamelog.js')).createLogReader = () => () => {};
  app.dock?.hide();
  require(path.join(ROOT, 'src', 'main.js'));

  const listing = (gone) => onText(['LISTED\t1\t3\t0\t1\tMurder Row (Mythic Keystone)\t8\t1\t16', ...Object.entries(PLAYERS).map(([name, [score, cls, , , role, spec]], i) =>
    [i, `${name}-Stormrage`, cls.toUpperCase(), role, 330, score, spec, i < 4 || !gone ? 'applied' : i === 4 ? 'declined' : 'cancelled'].join('\t'))].join('\n'));
  const wait = (ms) => new Promise((done) => setTimeout(done, ms));
  app.whenReady().then(async () => {
    const [win] = BrowserWindow.getAllWindows(), js = (code) => win.webContents.executeJavaScript(code);
    for (let i = 0; i < 50 && !await js('Boolean(window.api) && document.readyState === "complete"'); i++) await wait(100);
    win.setSize(...SIZE.split('x').map(Number));
    await js('api.openPanel(null)');
    listing(false);
    await wait(3000); // everyone is looked up while they still apply
    listing(true);
    await wait(500);
    if (DO) await js(`(async () => { ${DO} })()`).catch(() => console.log('NOTE this version cannot do that step'));
    await wait(1200);
    const boxes = await js(`[...document.querySelectorAll(${JSON.stringify(MARK)})].map((n) => n.getBoundingClientRect()).filter((r) => r.width && r.bottom > 0 && r.top < innerHeight).map((r) => {
      const z = devicePixelRatio, x = Math.max(3, r.left - 4), y = Math.max(3, r.top - 4);
      return [x, y, Math.min(innerWidth - 3, r.right + 4) - x, Math.min(innerHeight - 3, r.bottom + 4) - y].map((v) => Math.round(v * z)).join();
    })`);
    const picture = await win.webContents.capturePage();
    fs.writeFileSync(OUT, picture.toPNG());
    console.log(`RESULT ${JSON.stringify({ boxes, size: picture.getSize() })}`);
    app.exit();
  }).catch((e) => { console.log(e); app.exit(1); });
} else {
  const { execFileSync, execFile } = require('node:child_process'), { parseArgs } = require('node:util');
  const root = path.join(__dirname, '..'), git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
  const { values } = parseArgs({ options: { mark: { type: 'string' }, do: { type: 'string', default: '' }, from: { type: 'string' }, size: { type: 'string', default: '1100x570' } } });
  if (!values.mark) { console.error('Say what changed, for example: npm run pictures -- --mark ".departed"'); process.exit(1); }
  const from = values.from ?? git('describe', '--tags', '--abbrev=0'), out = path.join(root, 'docs', 'pictures', 'next'), temp = fs.mkdtempSync(path.join(os.tmpdir(), 'team-builder-pictures-'));
  const electron = (args, env = {}) => new Promise((done) => execFile(require('electron'), args, { env: { ...process.env, ...env }, timeout: 40_000 }, (e, stdout, stderr) => done(stdout + (e ? stderr : ''))));
  const make = async (name, ROOT) => {
    const DATA = path.join(temp, `${name}-data`), raw = path.join(temp, `${name}.png`);
    fs.mkdirSync(DATA);
    const said = await electron([__filename], { ROOT, DATA, OUT: raw, SIZE: values.size, DO: values.do, MARK: values.mark }), result = /RESULT (.*)/.exec(said);
    if (!result) throw new Error(`No picture of ${name}: ${said}`);
    if (said.includes('NOTE')) console.log(`${name}: this version cannot do --do, so look at the picture`);
    return { name, raw, ...JSON.parse(result[1]) };
  };
  (async () => {
    try {
      const old = path.join(temp, 'old'), tar = path.join(temp, 'old.tar');
      fs.mkdirSync(old);
      git('archive', '--format=tar', '-o', tar, from, 'src', 'addon', 'assets', 'package.json');
      execFileSync('tar', ['-xf', tar, '-C', old]);
      const pictures = await Promise.all([make('before', old), make('after', root)]);
      if (!pictures[1].boxes.length) throw new Error(`Nothing on the screen matches --mark "${values.mark}"`);
      fs.mkdirSync(out, { recursive: true });
      for (const { name, raw, boxes, size } of pictures) {
        const file = path.join(out, `${name}.png`);
        if (boxes.length) { fs.rmSync(file, { force: true }); await electron([path.join(__dirname, 'mark.js'), raw, file, ...boxes]); } else fs.copyFileSync(raw, file);
        if (!fs.existsSync(file)) throw new Error(`Could not mark ${name}`);
        console.log(`docs/pictures/next/${name}.png  ${name === 'before' ? from : 'your code'}, ${size.width} x ${size.height}, red boxes: ${boxes.length}`);
      }
    } finally { fs.rmSync(temp, { recursive: true, force: true }); }
  })().catch((e) => { console.error(e.message); process.exitCode = 1; });
}
