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
$('#textsize').append(...[['Automatic', 'auto'], ...[1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4].map((size) => [`${size * 100}%`, size])].map(([text, size]) => el('button', { 'data-size': size, onclick: () => api.setTextSize(size) }, text)));
$('#resetweights').onclick = () => api.setWeight();
$('#install').onclick = async () => { $('#installed').textContent = await api.installAddon(); };
$('#findupdate').onclick = () => (lastState.update ? api.openPanel('update') : api.update());
$('#windowmode').hidden = !api.windows;
$('#normalwindow').onchange = (event) => api.setNormalWindow(event.target.checked);
$('#quit').onclick = () => api.quit();
$('#pick').onclick = async () => { $('#installed').textContent = await api.pickFolder(); };
$('#paste').onclick = () => api.paste($('#names').value);
$('#savekey').onclick = async () => { if (await api.saveKey($('#wclid').value, $('#wclsecret').value)) $('#wclsecret').value = ''; };
$('#testkey').onclick = () => api.testKey();

function showSettings(state) {
  $('#normalwindow').checked = state.settings.normalWindow;
  for (const b of document.querySelectorAll('[data-part]')) b.setAttribute('aria-pressed', state.settings[b.dataset.kind][b.dataset.part] === Number(b.dataset.value));
  const { chosen, now, sizes } = state.textSize;
  for (const b of document.querySelectorAll('[data-size]')) {
    b.setAttribute('aria-pressed', b.dataset.size === String(chosen));
    b.hidden = b.dataset.size !== 'auto' && !sizes.includes(Number(b.dataset.size)); // the others do not fit on this screen
  }
  $('#sizenote').textContent = `Now ${Math.round(now * 100)}%${chosen !== 'auto' && Math.abs(now - chosen) > 0.01 ? `, because the window is ${now > chosen ? 'larger' : 'smaller'} than when you chose ${chosen * 100}%` : ''}. ${api.mac ? '⌘' : 'Ctrl'} and + or − changes it from anywhere, ${api.mac ? '⌘' : 'Ctrl'} and 0 makes it automatic again.`;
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
// The pictures come from the release on GitHub, only when their version is open. Without them only the text shows.
const large = $('#large');
let opened = 0;
large.onclick = () => { if (Date.now() - opened > 500) large.close(); }; // the second click of a double click would close it again
function screenshot(version, name) {
  const src = `https://github.com/matheus-bica/team-builder/releases/download/v${version}/${name.toLowerCase()}.png`, alt = `${name} version ${version}`;
  const show = () => { Object.assign(large.querySelector('img'), { src, alt }); large.showModal(); opened = Date.now(); };
  return el('figure', {}, el('figcaption', { class: 'quiet' }, name), el('button', { 'aria-label': `${alt}, show larger`, onclick: show }, el('img', { loading: 'lazy', src, alt: '', onerror(e) { e.target.closest('.shots')?.remove(); } })));
}
const madeOn = (date) => new Date(date).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const changesIn = (n) => el('details', { class: n.isNew ? 'part new' : 'part', open: n.isNew },
  el('summary', {}, el('b', { class: 'num' }, n.version), n.isNew ? el('span', { class: 'mark' }, 'New') : null, el('span', { class: 'quiet' }, madeOn(n.date))),
  el('ul', {}, ...n.changes.map((text) => el('li', {}, text))),
  n.pictures === false ? null : el('div', { class: 'shots' }, screenshot(n.version, 'Before'), screenshot(n.version, 'After')));

const PER_PAGE = 5;
let page = 0, drawn = null;
function showVersions({ news }) {
  if (drawn === page) return; // it only changes with the page, so what you opened stays open
  drawn = page;
  const pages = Math.ceil(news.length / PER_PAGE), turn = (by) => { page += by; showVersions({ news }); $('.versions').scrollTop = 0; $('.versions h2').focus(); };
  $('.versions').replaceChildren(
    el('h2', { tabindex: '-1' }, 'Versions'), el('p', { class: 'quiet' }, 'What changed in each version. The ones marked New came with your last update.'),
    ...news.slice(page * PER_PAGE, (page + 1) * PER_PAGE).map(changesIn),
    pages > 1 ? el('nav', { class: 'choice', 'aria-label': 'Pages' }, el('button', { disabled: page === 0, onclick: () => turn(-1) }, 'Newer'), el('span', { class: 'quiet num' }, `Page ${page + 1} of ${pages}`), el('button', { disabled: page === pages - 1, onclick: () => turn(1) }, 'Older')) : '');
}

let changes = null; // made once, so the pictures stay while applicants come in
function showUpdate(state) {
  const { update, addon, version } = state, old = oldAddon(state);
  const [title, text] = update ? ['Update available', update.download ? 'This one needs the full download. Your key and characters stay.' : 'The app closes and opens again. Your key and characters stay.']
    : old ? ['The addon is out of date', 'The addon in your game folder is not the one that belongs to this app.']
    : state.justUpdated ? ['Update finished', addon.installed ? 'Restart WoW if it is running, so it loads the new addon.' : 'Your key and characters are still here.'] : ['Everything is up to date', ''];
  const part = (name, ...rest) => el('section', { class: 'part' }, el('h3', {}, name), ...rest);
  const parts = [
    part('App', versions(version, update?.version), el('p', { class: 'quiet' }, update ? 'A new version is ready.' : 'Up to date.')),
    part('Addon', !addon.folder || !addon.installed ? el('b', {}, 'Not installed') : versions(addon.version, old ? addon.next : null),
      el('p', { class: 'quiet', title: addon.dir }, !addon.folder ? 'The app cannot find your World of Warcraft folder.' : !addon.installed ? `It is not in your WoW folder.${update ? ' You can install it after the update.' : ''}` : old ? `Found in your WoW folder. ${update?.download ? 'The new app offers the new addon when you open it.' : update ? 'It is updated together with the app, because they only work well as a pair. Restart WoW afterwards.' : 'A new version is ready.'}` : 'Found in your WoW folder. Up to date.'),
      ...(!addon.folder ? [el('button', { onclick: () => api.pickFolder() }, 'Choose folder')]
        : !update && (!addon.installed || old) ? [el('button', { class: 'action', id: 'addonnow', onclick: () => api.installAddon() }, addon.installed ? 'Update addon' : 'Install addon')] : []),
      addon.note && !update && !(state.justUpdated && addon.same) ? el('p', { class: 'note', role: 'status' }, addon.note) : null)];
  const news = update ? [] : [changes ??= el('div', {}, el('h3', {}, 'What changed'), ...state.news.filter((n) => n.isNew).map(changesIn), el('button', { onclick: () => api.openPanel('versions') }, 'All versions'))];
  $('.updates').replaceChildren(
    el('h2', {}, title), el('p', { class: 'quiet' }, text),
    ...(old ? [...parts, ...news] : [...news, ...parts]), // something to do goes first
    ...(update ? [el('p', { class: 'choice' }, el('button', { class: 'action', id: 'updatenow', onclick: () => api.update() }, update.download ? 'Open the download page' : old ? 'Update app and addon' : 'Update app'), el('button', { onclick: () => api.openPanel(null) }, 'Later'))] : []),
    el('p', { class: 'bad', role: 'alert' }, update ? state.updateNote : ''));
}

let started = false, before = null; // before: the panel that was open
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

const PANELS = { update: showUpdate, versions: showVersions, player: showPlayer, me: showMine, settings: showSettings };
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
  if (!started && !state.settings.hasKey) $('[data-part-of="settings"]').prepend($('#keypart')); // the first thing to do on a new computer
  started = true;
  if (panel !== 'update' && panel !== 'versions') large.close(); // or it would cover the applicants
  PANELS[panel]?.(state);
  if (panel === 'versions' && before !== panel) $('.versions h2').focus(); // the button that opened it is gone
  before = panel;
}));
