// The window: tabs, settings, and which part is open next to the list.
$('#hide').onclick = () => api.hide();
$('#back').onclick = () => api.openPanel(null);
document.querySelectorAll('[data-panel]').forEach((b) => { b.onclick = () => api.openPanel(b.dataset.panel); });

$('#getkey').onclick = () => api.open('https://www.warcraftlogs.com/api/clients/');
const SCORE = ['Mythic+ score', 'This season, on this character'], MAIN = ["Main character's score", 'Helps good players on an alt. Needs the Raider.IO addon in WoW'], PREVIOUS = ['Last season', 'Their score last season, or their main’s when that is higher'];
const PARTS = {
  weights: { parse: ['Parse', 'On the key closest to yours. Worth more above your key, less below'], level: ['Key level here', 'Their best run in your dungeon, compared with your key'], score: SCORE, main: MAIN, previous: PREVIOUS },
  raidWeights: { parse: ['Parse', 'Average of their best parses on the bosses of your raid and difficulty'], level: ['Boss kills', 'How many of the bosses they killed there, and how often'], score: SCORE, main: MAIN, previous: PREVIOUS },
};
const STEPS = [['Off', 0], ['Low', 1], ['Medium', 2], ['High', 4]];
for (const [kind, parts] of Object.entries(PARTS)) $(`#${kind}`).append(...Object.entries(parts).map(([part, [name, note]]) => el('div', { role: 'group', 'aria-label': name },
  el('span', {}, name, el('small', { class: 'quiet' }, note)),
  el('span', { class: 'steps' }, ...STEPS.map(([text, value]) => el('button', { 'data-kind': kind, 'data-part': part, 'data-value': value, onclick: () => api.setWeight(kind, part, value) }, text))))));
$('#resetweights').onclick = () => api.setWeight();
$('#install').onclick = async () => { $('#installed').textContent = await api.installAddon(); };
$('#findupdate').onclick = () => (lastState.update ? api.openPanel('update') : api.update());
$('#quit').onclick = () => api.quit();
$('#pick').onclick = async () => { $('#installed').textContent = await api.pickFolder(); };
$('#paste').onclick = () => api.paste($('#names').value);
$('#savekey').onclick = async () => { if (await api.saveKey($('#wclid').value, $('#wclsecret').value)) $('#wclsecret').value = ''; };
$('#testkey').onclick = () => api.testKey();

function showSettings(state) {
  for (const b of document.querySelectorAll('[data-part]')) b.setAttribute('aria-pressed', state.settings[b.dataset.kind][b.dataset.part] === Number(b.dataset.value));
  $('#testkey').hidden = !state.settings.hasKey;
  $('#raidorder').hidden = !state.settings.raids;
  $('#keystate').textContent = state.settings.hasKey ? `A key is saved on this computer. ${Math.round(100 * state.settings.used)}% of this hour’s allowance used.` : 'No key yet. Without one you see scores and runs, but no parses or logs.';
  if (!$('#wclid').value) $('#wclid').value = state.settings.wclId;
  $('#notice').textContent = state.notice ?? '';
  $('#version').textContent = `Version ${state.version}, made on ${new Date(state.settings.built).toLocaleString('en-GB', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}.`;
  $('#findupdate').textContent = state.update ? `See update ${state.update.version}` : 'Check for updates';
  $('#updatenote').textContent = state.updateNote;
  $('#folder').textContent = state.settings.wowDir;
  $('#hotkey').textContent = `${state.hotkey} shows or hides this window while you play. ${state.hotkey.replace(/.$/, 'Y')} opens your own parses.`;
}

// ---- the update screen: the app and the addon, each with its own state

const oldAddon = ({ addon }) => addon.folder && addon.installed && !addon.same;
const versions = (from, to) => el('b', { class: 'num' }, to && to !== from ? `${from ?? 'old'} → ${to}` : from ?? 'old');
function showUpdate(state) {
  const { update, addon, version } = state, old = oldAddon(state);
  const [title, text] = update ? ['Update available', update.download ? 'This one needs the full download. Your key and characters stay.' : 'The app closes and opens again. Your key and characters stay.']
    : old ? ['The addon is out of date', 'The addon in your game folder is not the one that belongs to this app.']
    : state.justUpdated ? ['Update finished', addon.installed ? 'Restart WoW if it is running, so it loads the new addon.' : 'Your key and characters are still here.'] : ['Everything is up to date', ''];
  const part = (name, ...rest) => el('section', { class: 'part' }, el('h3', {}, name), ...rest);
  $('.updates').replaceChildren(
    el('h2', {}, title), el('p', { class: 'quiet' }, text),
    part('App', versions(version, update?.version), el('p', { class: 'quiet' }, update ? 'A new version is ready.' : 'Up to date.')),
    part('Addon', !addon.folder || !addon.installed ? el('b', {}, 'Not installed') : versions(addon.version, old ? addon.next : null),
      el('p', { class: 'quiet', title: addon.dir }, !addon.folder ? 'The app cannot find your World of Warcraft folder.' : !addon.installed ? `It is not in your WoW folder.${update ? ' You can install it after the update.' : ''}` : old ? `Found in your WoW folder. ${update?.download ? 'The new app offers the new addon when you open it.' : update ? 'It is updated together with the app, because they only work well as a pair. Restart WoW afterwards.' : 'A new version is ready.'}` : 'Found in your WoW folder. Up to date.'),
      ...(!addon.folder ? [el('button', { onclick: () => api.pickFolder() }, 'Choose folder')]
        : !update && (!addon.installed || old) ? [el('button', { class: 'action', id: 'addonnow', onclick: () => api.installAddon() }, addon.installed ? 'Update addon' : 'Install addon')] : []),
      addon.note && !update && !(state.justUpdated && addon.same) ? el('p', { class: 'note', role: 'status' }, addon.note) : null),
    ...(update ? [el('p', { class: 'choice' }, el('button', { class: 'action', id: 'updatenow', onclick: () => api.update() }, update.download ? 'Open the download page' : old ? 'Update app and addon' : 'Update app'), el('button', { onclick: () => api.openPanel(null) }, 'Later'))] : []),
    el('p', { class: 'bad', role: 'alert' }, update ? state.updateNote : ''));
}

let started = false;
let shown = null, jumped = null;
function showPlayer(state) {
  const player = facing(findPlayer(state, state.selected));
  if (player && state.jump && state.jump.at !== jumped) unfolded.set(`${player.key} ${state.jump.dungeon}`, true);
  $('.detail').replaceChildren(player ? detail(player, state) : el('p', { class: 'empty' }, 'Choose a player to see all their dungeons, runs and logs.'));
  if (state.selected !== shown) { shown = state.selected; $('.detail').scrollTop = 0; }
  if (player && state.jump && state.jump.at !== jumped) { // a bar was clicked: go to that dungeon
    jumped = state.jump.at;
    [...document.querySelectorAll('[data-at]')].find((n) => same(n.dataset.at, state.jump.dungeon))?.scrollIntoView({ block: 'center' });
  }
}

const PANELS = { update: showUpdate, player: showPlayer, me: showMine, settings: showSettings };
start((state) => keepFocus(() => {
  const { panel } = state, player = findPlayer(state, state.selected);
  document.body.classList.toggle('wide', Boolean(panel));
  $('.pane').hidden = $('#back').hidden = !panel;
  for (const b of document.querySelectorAll('[data-panel]')) b.setAttribute('aria-pressed', b.dataset.panel === panel);
  for (const part of document.querySelectorAll('[data-part-of]')) part.hidden = part.dataset.partOf !== panel;
  $('[data-panel=player]').hidden = !player;
  $('[data-panel=player]').textContent = player?.name ?? '';
  const news = [state.update && 'app', oldAddon(state) && 'addon'].filter(Boolean).join(' and ');
  $('#update').hidden = !news;
  $('#update').textContent = `⚠ New ${news} version`;
  $('#hide').title = `Show or hide with ${state.hotkey}`;
  showStatus(state);
  showFilters(state);
  showRows(state);
  if (!started && !state.settings.hasKey) $('.settings').prepend($('#keypart')); // the first thing to do on a new computer
  started = true;
  PANELS[panel]?.(state);
}));
