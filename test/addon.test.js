// Runs the real addon in a Lua interpreter with a stand-in for WoW, then decodes what it draws.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { lua, lauxlib, lualib, to_luastring: L } = require('fengari');
const { decodeBitmap, parseMessage } = require('../src/message');
const { createWatcher } = require('../src/watcher');
const { createLogReader } = require('../src/gamelog');

function game(saved = '') {
  const S = lauxlib.luaL_newstate(), shots = [];
  lualib.luaL_openlibs(S);
  lua.lua_pushcfunction(S, (s) => { shots.push(JSON.parse(lua.lua_tojsstring(s, 1))); return 0; });
  lua.lua_setglobal(S, L('emit'));
  const run = (code) => { if (lauxlib.luaL_dostring(S, L(code))) throw new Error(lua.lua_tojsstring(S, -1)); };
  run(fs.readFileSync(path.join(__dirname, 'wow-stub.lua'), 'utf8'));
  run(fs.readFileSync(path.join(__dirname, '../addon/TeamBuilder/TeamBuilder.lua'), 'utf8'));
  run(saved);
  run('fire("ADDON_LOADED", "TeamBuilder")');
  return { run, shots };
}

function picture({ w, h, runs }, scale = 1, down = 0, tall = scale) {
  const width = 1000, height = 900, bitmap = Buffer.alloc(width * height * 4, 0x77);
  const fill = (x0, y0, x1, y1, v) => {
    for (let y = Math.round(y0 * tall); y < Math.round(y1 * tall); y++) {
      bitmap.fill(v, ((y + down) * width + Math.round(x0 * scale)) * 4, ((y + down) * width + Math.round(x1 * scale)) * 4);
    }
  };
  fill(0, 0, w, h, 20);
  for (const [x, y, rw, rh] of runs) fill(x, y, x + rw, y + rh, 230);
  return { bitmap, width, height };
}
const read = (shot, scale, down, tall) => { const p = picture(shot, scale, down, tall); return parseMessage(decodeBitmap(p.bitmap, p.width, p.height)); };

test('what the addon draws is what the app reads, at several scales', () => {
  const { run, shots } = game();
  run('SlashCmdList.TEAMBUILDER("test"); wait(6)');
  for (const scale of [0.75, 1, 1.5]) {
    assert.deepEqual(read(shots[0], scale).players.map((p) => p.name), ['Testone', 'Tësttwö', 'Тестри']);
  }
  assert.equal(read(shots[0], 1.035, 62).players.length, 3, 'below the notch of a MacBook in full screen');
});

test('sends on listing, on a real change, as a heartbeat, and once when closed', () => {
  const { run, shots } = game();
  run('LISTED = true; wait(5)');
  assert.equal(shots.length, 0, 'nothing before the loading screen is over');
  run('fire("PLAYER_ENTERING_WORLD"); wait(4)');
  assert.equal(shots.length, 1);
  run('N = 5; fire("LFG_LIST_APPLICANT_UPDATED"); wait(6)');
  const five = read(shots[1]);
  assert.deepEqual([five.total, five.players.length, five.activity, five.region, five.keyLevel], [5, 5, 'Murder Row (Mythic Keystone)', 'us', 17]);
  assert.equal(five.players[1].realm, 'Stormrage', 'own realm is added when WoW leaves it out');
  assert.equal(five.players[0].spec, 'Frost');
  assert.deepEqual(five.players.slice(0, 3).map((p) => [p.main, p.mainPrevious]), [[3900, 3700], [0, 0], [0, 0]], 'main character scores, and no crash without them');
  assert.deepEqual(five.players.map((p) => p.leaver), [false, false, true, false, false], 'WoW marks the third one as a leaver');
  assert.deepEqual(five.players.slice(0, 3).map((p) => [p.gameBest, p.relation]), [[{ level: 15, timed: false }, null], [{ level: 16, timed: true }, 'guild'], [null, null]], 'best key in the listed dungeon, as the game knows it');
  run('for i = 1, 5 do fire("LFG_LIST_APPLICANT_UPDATED"); wait(6) end'); assert.equal(shots.length, 2, 'no picture when WoW reports a change but the list is the same');
  run('wait(24)'); assert.equal(shots.length, 2);
  run('wait(8)'); assert.equal(shots.length, 3, 'heartbeat');
  run('for n = 6, 10 do N = n; fire("LFG_LIST_APPLICANT_UPDATED"); wait(1) end; wait(6)');
  assert.deepEqual([shots.length <= 5, read(shots.at(-1)).players.length], [true, 10], 'five people within five seconds share pictures');
  run('LISTED = false; wait(6)');
  assert.equal(read(shots.at(-1)).kind, 'CLOSED');
  const sent = shots.length;
  run('wait(90)'); assert.equal(shots.length, sent, 'silent when not listed');
});

test('counts names WoW hides and players over the limit instead of dropping them silently', () => {
  const { run, shots } = game();
  run('LISTED = true; N = 5; HIDE = true; fire("PLAYER_ENTERING_WORLD"); wait(4)');
  assert.deepEqual([read(shots[0]).total, read(shots[0]).hidden, read(shots[0]).players.length], [5, 1, 4]);
  run('HIDE = false; N = 60; fire("LFG_LIST_APPLICANT_UPDATED"); wait(6)');
  assert.deepEqual([read(shots[1]).total, read(shots[1]).players.length], [60, 40]);
  assert.equal(read(shots[1], 1.035, 62, 1).players.length, 40, 'a long list in a stretched screenshot from a MacBook in full screen');
});

test('people who leave stay in the message with the reason, until they apply again', () => {
  const { run, shots } = game();
  const gone = () => read(shots.at(-1)).left.map((p) => `${p.name} ${p.status}`).sort();
  run('LISTED = true; N = 5; fire("PLAYER_ENTERING_WORLD"); wait(4)');
  run('STATUS = { "declined", "invitedeclined", "inviteaccepted", "invited" }; for i = 1, 4 do fire("LFG_LIST_APPLICANT_UPDATED", i) end; GONE = { true, true, true }; wait(6)');
  const now = read(shots.at(-1));
  assert.deepEqual([now.total, now.players.map((p) => `${p.name} ${p.status}`)], [2, ['Plâyer4 invited', 'Plâyer5 applied']]);
  assert.deepEqual(gone(), ['Plâyer1 declined', 'Samerealm invitedeclined'], 'the one who joined is not listed as gone');
  run('GONE[5] = true; fire("LFG_LIST_APPLICANT_LIST_UPDATED"); wait(6)');
  assert.deepEqual(gone(), ['Plâyer1 declined', 'Plâyer5 gone', 'Samerealm invitedeclined'], 'vanished without a reason');
  run('GONE = { false, true, true, false, true }; STATUS[1] = "applied"; fire("LFG_LIST_APPLICANT_UPDATED", 1); wait(6)');
  assert.deepEqual(gone(), ['Plâyer5 gone', 'Samerealm invitedeclined']);
  run('LISTED = false; wait(6); LISTED = true; wait(6)');
  assert.deepEqual(gone(), [], 'a new listing starts clean');
});

test('sends the party you are building, but never a raid roster', () => {
  const { run, shots } = game();
  run('LISTED = true; N = 1; TEAM = 5; fire("PLAYER_ENTERING_WORLD"); wait(4)');
  const party = read(shots[0]);
  assert.deepEqual([party.total, party.players.length, party.teamSize], [1, 1, 5]);
  assert.deepEqual(party.team.map((p) => `${p.name}-${p.realm} ${p.role}`), ['Me-Stormrage ', 'Mate1-Area52 HEALER', 'Mate2-Area52 ', 'Mate3-Area52 '], 'a member who is still loading is left out');
  run('RAID = true; TEAM = 20; fire("GROUP_ROSTER_UPDATE"); wait(6)');
  assert.deepEqual([read(shots[1]).team.length, read(shots[1]).teamSize], [0, 0]);
});

test('says once after login who you are, without touching the applicant list', () => {
  const { run, shots } = game();
  run('fire("PLAYER_ENTERING_WORLD"); wait(60)');
  assert.equal(shots.length, 1);
  const { kind, me } = read(shots[0]);
  assert.deepEqual([kind, me.name, me.realm, me.class, me.role, me.spec], ['ME', 'Me', 'Stormrage', 'DRUID', 'HEALER', 'Restoration']);
});

test('/tb off stops screenshots, a lost screenshot is sent again', () => {
  const { run, shots } = game();
  run('SlashCmdList.TEAMBUILDER("off"); LISTED = true; fire("PLAYER_ENTERING_WORLD"); wait(60)');
  assert.equal(shots.length, 0);
  run('BROKEN = true; SlashCmdList.TEAMBUILDER("on"); wait(3); BROKEN = false; local n = SHOTS; wait(6); assert(SHOTS > n)');
});

test('shows the active indicator only while monitoring a listed group', () => {
  const { run, shots } = game();
  run('LISTED = true; fire("PLAYER_ENTERING_WORLD"); assert(not TeamBuilderStatus.shown)');
  run('wait(4); assert(TeamBuilderStatus.shown)');
  assert.equal(shots.length, 1);
  run('LISTED = false; fire("LFG_LIST_ACTIVE_ENTRY_UPDATE"); wait(1); assert(not TeamBuilderStatus.shown)');
  assert.equal(shots.length, 1, 'the indicator updates during the screenshot cooldown');
  run('LISTED = 1; fire("LFG_LIST_ACTIVE_ENTRY_UPDATE"); wait(1); assert(TeamBuilderStatus.shown)'); // in the game a yes is not always exactly true
  run('SlashCmdList.TEAMBUILDER("off"); assert(not TeamBuilderStatus.shown)');
  run('SlashCmdList.TEAMBUILDER("on"); wait(1); assert(TeamBuilderStatus.shown)');
  run('fire("PLAYER_ENTERING_WORLD"); assert(not TeamBuilderStatus.shown)');
});

test('icon settings preview, resize and move the icon, then restore saved options', () => {
  const { run } = game();
  run(`
    fire("PLAYER_ENTERING_WORLD"); wait(4)
    SlashCmdList.TEAMBUILDER("settings")
    assert(OPEN_SETTINGS == "Team Builder")
    local icon, preview, slider, unlock = TeamBuilderStatus, TeamBuilderIconPreview, TeamBuilderIconSize, TeamBuilderUnlockIcon
    assert(not icon.shown and icon.mouseEnabled and unlock:GetChecked())
    assert(icon.w == 41 and icon.h == 41 and slider.value == 41)
    preview.scripts.OnClick(preview)
    wait(1)
    assert(icon.shown)
    slider:SetValue(64)
    assert(icon.w == 64 and icon.h == 64 and TeamBuilderDB.iconSize == 64)
    unlock:SetChecked(true)
    unlock.scripts.OnClick(unlock)
    assert(icon.mouseEnabled)
    icon.scripts.OnDragStart(icon)
    assert(icon.moving)
    icon:SetPoint("BOTTOMRIGHT", UIParent, "BOTTOMRIGHT", -50, 80)
    icon.scripts.OnDragStop(icon)
    local pos = TeamBuilderDB.iconPosition
    assert(not icon.moving and pos.point == "BOTTOMRIGHT" and pos.relativePoint == "BOTTOMRIGHT")
    assert(pos.x == -50 and pos.y == 80)
    unlock:SetChecked(false)
    unlock.scripts.OnClick(unlock)
    assert(not icon.mouseEnabled and TeamBuilderDB.iconUnlocked == false)
    preview.scripts.OnClick(preview)
    assert(not icon.shown)
  `);
  const restored = game(`TeamBuilderDB = {
    iconSize = 64, iconUnlocked = false,
    iconPosition = { point = "BOTTOMRIGHT", relativePoint = "BOTTOMRIGHT", x = -50, y = 80 }
  }`);
  restored.run(`
    local icon = TeamBuilderStatus
    assert(icon.w == 64 and icon.h == 64 and TeamBuilderIconSize.value == 64)
    assert(icon.point == "BOTTOMRIGHT" and icon.x == -50 and icon.y == 80)
    assert(not icon.mouseEnabled and not icon.shown and not TeamBuilderUnlockIcon:GetChecked())
  `);
});

test('the refresh button in WoW and /tb refresh send the same list again, once', () => {
  const { run, shots } = game();
  run('LISTED = true; N = 3; fire("PLAYER_ENTERING_WORLD"); wait(10)');
  const before = shots.length;
  run('clickRefresh(); wait(2)');
  assert.deepEqual([shots.length, read(shots.at(-1)).players.length], [before + 1, 3]);
  run('SlashCmdList.TEAMBUILDER("refresh"); wait(10)');
  assert.equal(shots.length, before + 2);
  run('LISTED = false; wait(10); clickRefresh(); SlashCmdList.TEAMBUILDER("refresh"); wait(10)');
  assert.equal(shots.length, before + 3, 'only the closing picture when not listed');
});

test('watcher deletes only our pictures and shows only fresh ones', () => {
  const { run, shots } = game();
  run('SlashCmdList.TEAMBUILDER("test"); wait(6)');
  let unread = 0;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gl-')), got = [], now = Date.now();
  const add = (name, body, ageMs) => {
    fs.writeFileSync(path.join(dir, name), body);
    fs.utimesSync(path.join(dir, name), (now - ageMs) / 1000, (now - ageMs) / 1000);
  };
  add('WoWScrnShot_122626_000001.jpg', 'ours', 1000);
  add('WoWScrnShot_122626_000002.jpg', 'ours', 600_000);    // left over while the app was closed
  add('WoWScrnShot_122626_000003.jpg', 'holiday', 1000);
  add('WoWScrnShot_122626_000004.jpg', 'ours', 9_000_000);  // older than the last time the app ran
  add('notes.jpg', 'ours', 1000);
  const load = (file) => (fs.readFileSync(file, 'utf8') === 'ours' ? picture(shots[0]) : { bitmap: Buffer.alloc(4e6), width: 1000, height: 1000 });
  const tick = createWatcher({ dir, load, since: now - 3_600_000, now: () => now, onText: (t) => got.push(t), onUnread: () => { unread++; } });
  for (let i = 0; i < 8; i++) tick();
  assert.deepEqual(fs.readdirSync(dir).sort(), ['WoWScrnShot_122626_000003.jpg', 'WoWScrnShot_122626_000004.jpg', 'notes.jpg']);
  assert.deepEqual([got.length, unread], [1, 1]);
  fs.rmSync(dir, { recursive: true });
});

// WoW with a log, as a file that only grows when WoW has 32 KB to write.
function gameWithLog() {
  const { run, shots } = game(), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gl-')), file = path.join(dir, 'General.log'), got = [];
  run('C_Log = { LogMessage = function(m) emit(\'"\' .. m .. \'"\') end }');
  let waiting = '', pictures = 0;
  fs.writeFileSync(file, '');
  return {
    run, got, file, dir, tick: createLogReader({ file, onText: (t) => got.push(parseMessage(t)) }), get pictures() { return pictures; },
    write() {
      for (const m of shots.splice(0)) {
        if (typeof m !== 'string') { pictures++; continue; }
        waiting += `12/28 00:18:23.712  [N][Lua] ${m}\r\n`;
        if (waiting.length >= 32768) { fs.appendFileSync(file, waiting); waiting = ''; }
      }
    },
  };
}

test('sends through the log of WoW without any screenshot, and the app gets the whole list at once', () => {
  const g = gameWithLog(), next = (code) => { g.run(code); g.write(); g.tick(); return g.got.at(-1); };
  assert.deepEqual(next('LISTED = true; N = 5; fire("PLAYER_ENTERING_WORLD"); wait(4)').players.map((p) => p.name), ['Plâyer1', 'Samerealm', 'Plâyer3', 'Plâyer4', 'Plâyer5']);
  assert.equal(next('N = 60; fire("LFG_LIST_APPLICANT_UPDATED"); wait(3)').players.length, 40, 'a list of many lines');
  assert.equal(next('LISTED = false; wait(3)').kind, 'CLOSED');
  assert.deepEqual([g.got.length, g.pictures], [3, 0]);
  next('SlashCmdList.TEAMBUILDER("pictures"); LISTED = true; wait(8)');
  assert.deepEqual([g.got.length, g.pictures > 0], [3, true], '/tb pictures goes back to screenshots');
  fs.rmSync(g.dir, { recursive: true });
});

test('the log: half a line waits, a damaged list is skipped, a new game starts over, an old file is ignored', () => {
  const g = gameWithLog();
  g.run('SlashCmdList.TEAMBUILDER("test"); wait(1)'); g.write();
  const all = fs.readFileSync(g.file, 'utf8'), cut = all.indexOf('TeamBuilder 1.1') + 200, count = (text, how = 'writeFileSync') => { fs[how](g.file, text); g.tick(); return g.got.length; };
  assert.equal(count(all.slice(0, cut)), 0);
  assert.equal(count(all.slice(cut), 'appendFileSync'), 1);
  assert.equal(count('new game\r\n'), 1);
  assert.equal(count(all.replace(/(1\.1\/\d+ .{60})../, '$1ff'), 'appendFileSync'), 1, 'damaged');
  assert.equal(count(all, 'appendFileSync'), 2);
  fs.writeFileSync(g.file, all);
  const old = [], fresh = [], minutes = (n) => () => Date.now() + n * 60_000;
  createLogReader({ file: g.file, onText: (t) => old.push(t), now: minutes(5) })();
  createLogReader({ file: g.file, onText: (t) => fresh.push(t) })();
  assert.deepEqual([old.length, fresh.length], [0, 1]);
  fs.rmSync(g.dir, { recursive: true });
});
