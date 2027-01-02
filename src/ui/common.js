// Shared by all parts of the window. Everything from the game or the web goes in as text, never as HTML.
const CLASS_COLORS = {
  WARRIOR: '#c69b6d', PALADIN: '#f48cba', HUNTER: '#aad372', ROGUE: '#fff468', PRIEST: '#ffffff', DEATHKNIGHT: '#e8495f',
  SHAMAN: '#3f8cf0', MAGE: '#3fc7eb', WARLOCK: '#9c9cf0', MONK: '#00ff98', DRUID: '#ff7c0a', DEMONHUNTER: '#c85ae0', EVOKER: '#45b39c',
};
// Racials that change what a player can do for the group. Damage and healing racials are left out.
const RACIALS = {
  'Night Elf': 'Shadowmeld: can skip mechanics aimed at them', Dwarf: 'Stoneform: removes their own bleeds and debuffs',
  'Dark Iron Dwarf': 'Fireblood: removes their own bleeds and debuffs', 'Blood Elf': 'Arcane Torrent: removes a buff from nearby enemies',
  Tauren: 'War Stomp: stuns nearby enemies', 'Highmountain Tauren': 'Bull Rush: knocks down enemies in a line', 'Kul Tiran': 'Haymaker: stuns and knocks back one enemy',
  Pandaren: 'Quaking Palm: incapacitates one enemy', Human: 'Will to Survive: breaks stuns on themselves', Gnome: 'Escape Artist: breaks roots and slows on themselves',
};
const REASONS = {
  invited: 'invited', declined: 'declined by you', declined_full: 'declined, group full', declined_delisted: 'declined, listing closed',
  invitedeclined: 'declined your invite', timedout: 'application expired', cancelled: 'left', failed: 'left', gone: 'left',
};
const LEAVER = 'Keystone Deserter: WoW gives this mark to players who repeatedly leave Mythic+ keys before the end.';
const everyone = (state) => [...state.players, ...state.left];
// The player as the damage or healing switch shows them.
const facing = (p) => (p?.alt ? { ...p, ...p.alt } : p);
const findPlayer = (state, key) => [...everyone(state), ...(state.me ? [state.me] : [])].find((p) => p.key === key);
const ROLES = { TANK: 'Tank', HEALER: 'Healer', DAMAGER: 'DPS' };

const $ = (selector) => document.querySelector(selector);
function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(props)) {
    if (name === 'style') node.style.cssText = value;
    else if (name.startsWith('on')) node[name] = value;
    else if (value != null && value !== false) node.setAttribute(name, value);
  }
  node.append(...children.filter((c) => c != null));
  return node;
}

const day = (date) => new Date(date).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
const same = (a, b) => a.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '') === b.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
const clock = (ms) => `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}`;
// The colours Warcraft Logs uses for percentiles, a little lighter where they are hard to read on dark.
const timeLeft = (run) => (run.limit >= run.ms ? `${clock(run.limit - run.ms)} left` : `${clock(run.ms - run.limit)} over`);
// One + for each level the key went up: +12, ++12 or +++12. A key over time has one too, the text says it was over.
// Runs from the logs only have a time: 20% of the timer left is 2 levels, 40% is 3, as in bestRun (src/record.js).
const keyText = (run, limit = run.limit) => '+'.repeat(Math.max(1, run.upgrades ?? (run.ms && limit ? (run.ms <= limit * 0.6 ? 3 : run.ms <= limit * 0.8 ? 2 : 1) : 1))) + run.level;
const limitOf = (name, state) => [...everyone(state), state.me].flatMap((p) => p?.rio?.data?.best ?? []).find((r) => same(r.dungeon, name))?.limit; // a dungeon's timer is the same for everyone
const parseColor = (p) => (p >= 100 ? '#e5cc80' : p >= 99 ? '#f07db8' : p >= 95 ? '#ff9130' : p >= 75 ? '#c583ff' : p >= 50 ? '#5fa4ff' : p >= 25 ? '#5fe04c' : '#b3b0aa');
const classStyle = (p) => (CLASS_COLORS[p.class] ? `--class:${CLASS_COLORS[p.class]}` : '');
// Every group that applies gets the next colour and keeps it while the list moves.
const GROUP_COLORS = ['#5fa8f5', '#e8925a', '#b58cf0', '#74c48a'], groupColors = new Map();
function groupStyle({ group, join }) {
  if (!join) return '';
  if (!groupColors.has(group)) groupColors.set(group, GROUP_COLORS[groupColors.size % GROUP_COLORS.length]);
  return `;--group:${groupColors.get(group)}`;
}
const scoreStyle = (p) => (/^#[0-9a-f]{6}$/i.test(p.rio?.data?.color) ? `color:color-mix(in srgb, ${p.rio.data.color} 78%, white)` : '');
// A picture that cannot load disappears instead of showing a broken icon.
const picture = (src, props = {}) => el('img', { src, alt: '', draggable: 'false', onerror: (e) => { e.target.style.visibility = 'hidden'; }, ...props });
const ROLE_ICONS = { TANK: 'M8 1 14 3v5c0 4-3 6-6 7-3-1-6-3-6-7V3z', HEALER: 'M6 2h4v4h4v4h-4v4H6v-4H2V6h4z', DAMAGER: 'M14 1 13 6 7 12 9 14 7.500 15 5 13 2.500 15.500.500 13.500 3 11 1 8.500 2 7 4 9 10 3z' };
function roleIcon(role) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  svg.setAttribute('viewBox', '0 0 16 16');
  path.setAttribute('d', ROLE_ICONS[role]);
  svg.append(path);
  return el('span', { class: `role ${role.toLowerCase()}`, role: 'img', 'aria-label': ROLES[role], title: ROLES[role] }, svg);
}
const portrait = (p) => el('span', { class: 'face' }, p.rio?.data?.portrait ? picture(p.rio.data.portrait, { class: 'portrait' }) : el('span', { class: 'portrait' }), ROLE_ICONS[p.role] ? roleIcon(p.role) : null);

// The game does not always send the spec. Raider.IO's is only right when it fits the role they applied for.
const SPEC_ROLES = { Protection: 'TANK', Blood: 'TANK', Brewmaster: 'TANK', Guardian: 'TANK', Vengeance: 'TANK', Holy: 'HEALER', Discipline: 'HEALER', Restoration: 'HEALER', Mistweaver: 'HEALER', Preservation: 'HEALER' };
function specOf(p) {
  const spec = p.spec || p.rio?.data?.spec;
  return p.spec || (spec && (!p.role || (SPEC_ROLES[spec] ?? 'DAMAGER') === p.role)) ? spec : ROLES[p.role];
}

// The role they played when it is not the one they applied for. Its parse says nothing about them in this role.
const inText = (role) => (role === 'DAMAGER' ? 'DPS' : ROLES[role].toLowerCase());
function otherRole(run, player) {
  if (!run?.spec || !player.role || player.group === 'ME') return null;
  const role = SPEC_ROLES[run.spec] ?? 'DAMAGER';
  return role === player.role ? null : { role, kind: role.toLowerCase(), text: `as ${inText(role)}`, title: `Played as ${run.spec}, but they applied as ${player.spec || inText(player.role)}.` };
}
// A key or parse, in a frame with the icon of the role when it was played in another role.
const played = (swap, text, { style, kind = '', ...props } = {}) => (swap ? el('span', { ...props, class: `num swapped ${swap.kind}`, title: swap.title }, roleIcon(swap.role), text) : el('span', { ...props, class: `num ${kind}`, style }, text));
const asRole = (swap, text = swap.text) => el('small', { class: `as ${swap.kind}`, title: swap.title }, text);

const compact = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 });
// Switches every number between damage and healing. The player's role decides where it starts.
const viewSwitch = (player) => el('span', { class: 'steps', role: 'group', 'aria-label': 'Show damage or healing' },
  ...[['Damage', false], ['Healing', true]].map(([text, healing]) => el('button', { 'aria-pressed': String(player.healing === healing), title: player.healing === healing ? null : 'Loads other logs the first time: 1 Warcraft Logs point per loaded dungeon', onclick: () => api.setView(player.key, healing) }, text)));
const compare = (level, target) => (level > target ? `${level - target} above` : level < target ? `${target - level} below` : 'same level');

// DPS or HPS in the log of their best key. It comes with the parse.
function runLine(player) {
  const { rank: { log }, role } = player, swap = otherRole(log, player);
  if (log?.amount == null) return null;
  return el('span', { class: 'line', title: `In their +${log.level} log from ${day(log.date)}` }, el('b', {}, compact.format(log.amount), el('span', { class: 'unit' }, role === 'HEALER' ? ' hps' : ' dps')), el('span', { class: 'quiet' }, `at +${log.level}`), swap ? el('span', { class: `as ${swap.kind}`, title: swap.title }, `as ${log.spec}`) : null);
}

// What to say while a site has no answer. Returns null when there is data to show.
function gap(part, ...none) {
  if (part?.status === 'ok') return null;
  if (part?.status === 'none') return el('span', { class: 'quiet' }, ...none);
  if (part?.status === 'hidden') return el('span', { class: 'flag', title: 'This player hides their logs on Warcraft Logs, so nobody can check their parses.' }, 'logs hidden');
  if (part?.status === 'error') return el('span', { class: 'quiet', title: part.message }, 'no answer');
  if (part?.status === 'off') return el('span', { class: 'quiet', title: 'Raid logs are turned off for now, to save Warcraft Logs points. The order uses boss kills.' }, 'raid logs off');
  return el('span', { class: 'quiet' }, part ? '…' : '–');
}

// Pointing at anything with these attributes lists the player's older runs of that dungeon.
const older = (player, name) => ({ 'data-player': player.key, 'data-dungeon': name });
const bar = (player, name, value, kind, style, extra) => el('span', { class: `slot ${kind}`, ...older(player, name) }, el('span', {}, el('i', { style })), el('small', {}, String(value ?? '–')), extra);

function strip(player, state) {
  const best = player.rio?.data?.best;
  if (!best) return el('div', { class: 'strip' });
  const names = state.dungeons.length ? state.dungeons.map((d) => d.name) : best.map((r) => r.dungeon);
  // One scale for the whole list. Starting 10 levels under the top key makes +15 and +19 look different.
  const top = Math.max(...everyone(state).flatMap((p) => p.rio?.data?.best.map((r) => r.level) ?? []));
  return el('div', { class: 'strip', role: 'img', 'aria-label': best.map((r) => `${r.dungeon} +${r.level}`).join(', ') },
    ...names.map((name) => {
      const run = best.find((r) => r.dungeon === name);
      return bar(player, name, run?.level, `${run ? (run.timed ? '' : 'late') : 'none'} ${name === state.dungeon ? 'here' : ''}`, `height:${run ? Math.max(12, 100 - 9 * (top - run.level)) : 5}%`);
    }));
}

// In a raid: one bar per boss, height and colour are the best parse on it.
function bossStrip(player, state) {
  const bosses = player.raid?.data?.bosses;
  return el('div', { class: 'strip counted', role: 'img', 'aria-label': (bosses ?? []).map((b) => `${b.name} ${b.percent ?? 'no parse'}, ${b.kills} kills`).join(', ') },
    ...(bosses ?? []).map((b) => bar(player, b.name, b.percent, b.percent === null ? 'none' : '',
      b.percent === null ? 'height:5%' : `height:${Math.max(12, b.percent)}%;background:${parseColor(b.percent)};border-color:${parseColor(b.percent)}`,
      el('small', { class: 'kills' }, b.kills ? `×${b.kills}` : ''))));
}

// Bosses killed at the listed difficulty, or their best progress when that is none.
function raidProgress(player, state) {
  const p = player.progress;
  if (!p) return el('span', { class: 'quiet' }, 'no kills');
  return el('span', {}, el('span', { class: 'num' }, `${p.killed}/${p.total}`), el('small', {}, p.killed || !p.best ? state.raid.difficulty.name : `best ${p.best}`));
}

// An update replaces buttons. This puts the keyboard back on the same one.
function keepFocus(update) {
  const name = (b) => b.id || b.ariaLabel || b.textContent, alike = (b) => [...document.querySelectorAll('button')].filter((o) => name(o) === name(b));
  const at = document.activeElement, place = at?.matches('button') ? alike(at).indexOf(at) : -1, inList = at?.closest('.rows');
  update();
  if (place >= 0 && !at.isConnected) (alike(at)[place] ?? alike(at)[0])?.focus({ preventScroll: true });
  else if (at?.isConnected && at !== document.activeElement) at.focus({ preventScroll: true }); // taken out and put back
  if (inList && document.activeElement === document.body) ([...document.querySelectorAll('.rows:not([hidden]) .row')].at(-1) ?? document.querySelector('[data-panel=me]')).focus({ preventScroll: true }); // cleared or gone after a while
}

// The game knows the score of this moment, Raider.IO can be hours behind.
const scoreOf = (p) => p.score || p.rio?.data?.score || 0;
// Scores that put the current one in context: [value, text, worth noticing].
function otherScores(player) {
  const { score: listed, previous, roleScores } = player.rio?.data ?? {}, score = scoreOf(player), asRole = roleScores?.[player.role];
  const list = [];
  if (player.main > score) list.push([Math.round(player.main), 'on their main', true]);
  if (previous) list.push([Math.round(previous), 'last season', previous > score]);
  if (player.mainPrevious > (previous ?? 0)) list.push([Math.round(player.mainPrevious), 'on their main last season', false]);
  if (roleScores && asRole < listed - 1) list.push([Math.round(asRole), `as ${{ TANK: 'tank', HEALER: 'healer', DAMAGER: 'DPS' }[player.role]}`, false]);
  return list;
}

// "3 keys with you, 2 timed, up to +17"
function withYou({ together, logs }) {
  if (!together.length) return null;
  if (logs?.data?.all === false) return 'Did keys with you'; // the count needs the logs of every dungeon
  const timed = together.filter((r) => r.timed).length, highest = Math.max(...together.map((r) => r.level));
  return `${together.length} ${together.length === 1 ? 'key' : 'keys'} with you, ${timed} timed, ${together.length === 1 ? 'at' : 'up to'} +${highest}`;
}

function row(player, state) {
  const { rio, wcl, bestHere } = player;
  const score = scoreOf(player);
  const facts = [specOf(player), player.ilvl || ''];
  const { log } = player.rank, race = rio?.data?.race, reason = REASONS[player.status], rounded = (n) => Math.round(n);
  const late = state.dungeon && player.keys?.find((k) => same(k.dungeon, state.dungeon))?.late;
  let here = bestHere ? null : gap(rio, 'no profile'); // the game may know it without Raider.IO
  if (!here && state.raid) here = raidProgress(player, state);
  else if (!here) {
    const run = bestHere ?? (state.dungeon ? null : [...rio.data.best].sort((a, b) => b.level - a.level)[0]), swap = otherRole(run, player);
    here = run
      ? el('span', {}, played(swap, keyText(run), { kind: !state.target || !state.dungeon ? '' : run.level >= state.target ? 'good' : run.level < state.target - 1 ? 'bad' : '', title: [state.target && state.dungeon ? compare(run.level, state.target) : '', run.ms ? `${clock(run.ms)} of ${clock(run.limit)}` : ''].filter(Boolean).join(', ') || null }),
        swap ? asRole(swap) : null,
        el('small', {}, !state.dungeon ? 'best key' : !state.target ? 'timed here' : compare(run.level, state.target)), run.ms && state.dungeon ? el('small', {}, timeLeft(run)) : null)
      : late ? el('span', { class: 'quiet' }, 'none', el('small', {}, 'in time')) : el('span', { class: 'quiet' }, 'none here');
  }
  // Always the parse of the key next to it, also when that key has no log.
  const site = state.raid ? player.raid : state.dungeon && bestHere ? player.logs ?? wcl : wcl, healer = player.role === 'HEALER', { counts } = player.rank;
  let parse = state.settings.hasKey ? gap(site, ...(late ? ['no log', el('small', {}, 'in time')] : [state.dungeon ? 'no logs here' : 'no logs'])) : el('span', { class: 'quiet', title: 'Add a Warcraft Logs key in Settings' }, 'logs off');
  if (!parse && state.dungeon && bestHere) {
    const swap = otherRole(log, player), easy = state.target - bestHere.level > 2, order = counts ? `The order counts ${counts === log ? 'it' : `their ${counts.percent} at +${counts.level}`} as ${rounded(player.rank.parse)}, because of the key level.` : 'Nothing counts in the order.';
    parse = log?.percent == null ? el('span', { class: 'quiet', title: `${log ? 'Not ranked yet' : 'No log'} of their best key here. ${order}` }, log ? 'no parse' : 'no log', el('small', {}, `at +${bestHere.level}`))
      : el('span', { title: `${healer ? 'Healing' : 'Damage'} parse of their best key here. ${order}` }, played(swap, String(log.percent), { style: easy ? 'color:var(--quiet)' : `color:${parseColor(log.percent)}` }),
        swap ? asRole(swap) : el('small', {}, easy ? `${state.target - log.level} below key` : `${healer ? 'heal' : 'dmg'} at +${log.level}`));
  } else if (!parse) {
    const value = site.data.average;
    parse = el('span', { title: `Average ${healer ? 'healing' : 'damage'} parse` }, el('span', { class: 'num', style: `color:${parseColor(value)}` }, String(value)), el('small', {}, `avg. ${healer ? 'heal' : 'dmg'}`));
  }
  return el('button', { class: `row ${player.gone ? 'gone' : ''} ${player.join ?? ''}`, 'data-key': player.key, 'aria-current': state.panel === 'player' && state.selected === player.key, style: classStyle(player) + groupStyle(player), onclick: (e) => api.select(player.key, e.target.closest('[data-dungeon]')?.dataset.dungeon) },
    portrait(player),
    el('span', { class: 'who', title: `${player.name}-${player.realm}\nRank: score ${rounded(player.rank.score)}, ${state.raid ? 'boss kills' : 'key level'} ${rounded(player.rank.level)}, parse ${rounded(player.rank.parse)}, main ${rounded(player.rank.main)}, last season ${rounded(player.rank.previous)} of 100` },
      el('b', {}, player.name), player.leaver ? el('em', { class: 'leaver', 'data-warning': LEAVER }, 'leaver') : null, player.relation ? el('em', { class: 'relation' }, player.relation === 'guild' ? 'your guild' : 'friend') : null, player.join === 'first' ? el('em', { class: 'together-tag', title: 'They applied together, so you accept or decline all of them.' }, `group of ${player.inGroup}`) : null, reason ? el('em', { class: 'reason' }, reason) : null,
      el('small', {}, race ? el('span', { class: 'race' }, el('span', { class: RACIALS[race] ? 'racial' : '', title: RACIALS[race] }, race), ', ') : null, facts.filter(Boolean).join(', '))),
    el('span', { class: 'score', title: otherScores(player).map(([value, text]) => `${value} ${text}`).join('\n') }, el('span', { class: 'num', style: scoreStyle(player) }, score ? String(Math.round(score)) : '–'),
      ...(player.main > score ? [el('small', { class: 'racial' }, `main ${Math.round(player.main)}`)] : rio?.data?.previous ? [el('small', {}, `last ${Math.round(rio.data.previous)}`)] : [])),
    el('span', { class: 'here' }, here), state.raid ? bossStrip(player, state) : strip(player, state), el('span', { class: 'parse' }, parse), state.raid || player.gone ? null : runLine(player),
    withYou(player) ? el('span', { class: 'with' }, withYou(player)) : null);
}

// What you listed is the title: the dungeon with the level of your key, or the raid. Without a listing only the status.
function showStatus({ status, raid, dungeon, dungeons, keyKnown, target, players, left }) {
  const node = document.querySelector('.status'), waiting = !players.length && !left.length; // the list itself says it then
  const title = raid ? `${raid.name}, ${raid.difficulty.name}` : dungeon, level = keyKnown ? `+${target}` : '', image = dungeon && dungeons.find((d) => d.name === dungeon)?.icon;
  const more = [keyKnown && 'Your key', !waiting && status.text].filter(Boolean).join(', '), now = JSON.stringify([title, level, image, more, status.level, waiting]);
  if (node.dataset.now === now) return; // or a screen reader says it again
  node.dataset.now = now;
  node.dataset.level = waiting ? 'ok' : status.level;
  if (title) node.replaceChildren(...[image ? picture(image) : null, el('span', {}, el('b', {}, title, level ? el('span', { class: 'num' }, ` ${level}`) : null), more ? el('small', {}, more) : null)].filter(Boolean));
  else node.textContent = waiting ? 'Team Builder' : status.text;
}

// Nobody to show yet: a party of five that fills up while the app waits. Only its text is replaced, or the animation would start over.
function showWaiting(state) {
  const box = document.querySelector('.waiting'), party = box.querySelector('.party'), { level, text, hint, step } = state.status, button = box.querySelector('#step');
  box.hidden = Boolean(state.players.length || state.left.length);
  for (const part of ['.filters', '.rows']) document.querySelector(`.list > ${part}`).hidden = !box.hidden;
  if (box.hidden) return;
  if (!party.children.length) party.append(...['TANK', 'HEALER', 'DAMAGER', 'DAMAGER', 'DAMAGER'].map(roleIcon));
  box.dataset.level = level;
  box.querySelector('h2').textContent = text;
  box.querySelector('p').textContent = hint ?? '';
  button.hidden = !step;
  if (step) { button.textContent = step[1]; button.onclick = () => api[step[0]](); }
}

function showRows(state) {
  const list = document.querySelector('.rows'), shown = state.players.filter((p) => p.passes), out = state.players.length - shown.length, focused = document.activeElement?.dataset?.key;
  const mine = state.panel === 'me' && state.me, parts = [...everyone(state).flatMap((p) => [p.rio, p.wcl, p.logs, p.raid]), ...(mine ? [mine.rio, mine.logs, ...mine.raids.flatMap((r) => r.levels.map((l) => l.found))] : [])].filter(Boolean);
  const busy = parts.some((x) => x.busy || x.status === 'loading'), failed = parts.find((x) => x.stale || x.status === 'error');
  const trouble = document.querySelector('#trouble');
  const { logsBack } = state.settings;
  trouble.textContent = logsBack ? `Logs are back in ${logsBack} min` : failed && !busy ? 'Some lookups failed' : '';
  trouble.title = logsBack ? 'This hour’s Warcraft Logs points are used up. Missing logs load by themselves when they are back.' : failed?.stale ?? failed?.message ?? '';
  // Groups are accepted as one, so they stay together and rank by their weakest member.
  const weakest = (p, all) => Math.min(...all.filter((o) => o.group === p.group).map((o) => o.rank.total));
  // One list. Whoever applied for a role your team already has goes below the rest, with everyone they applied with.
  const filled = (p, all) => Number(Boolean(state.open) && all.some((o) => o.group === p.group && o.role && !state.open.includes(o.role)));
  const inOrder = (players) => players.map((p) => ({ p, at: weakest(p, players), filled: filled(p, players) }))
    .sort((a, b) => a.filled - b.filled || b.at - a.at || (a.p.group === b.p.group ? b.p.rank.total - a.p.rank.total : a.p.group < b.p.group ? -1 : 1))
    .map(({ p }, i, all) => row({ ...p, join: p.inGroup < 2 ? null : all[i - 1]?.p.group !== p.group ? 'first' : all[i + 1]?.p.group !== p.group ? 'last' : 'middle' }, state));
  list.replaceChildren(
    ...(out ? [el('p', { class: 'filtered' }, shown.length ? `${out} hidden by your filter` : `None of the ${out} applicants match your filter`, el('button', { onclick: () => api.setFilter({ roles: [], classes: [] }) }, 'Show all'))] : []),
    ...inOrder(shown),
    ...(state.left.length ? [el('div', { class: 'heading departed' }, el('h2', {}, 'No longer applying'), state.left.some((p) => state.panel !== 'player' || p.key !== state.selected) ? el('button', { 'aria-label': 'Clear people who no longer apply', title: 'Remove them now. By themselves they disappear after 15 seconds', onclick: () => api.clearLeft() }, 'Clear') : null), ...state.left.map((p) => row({ ...p, gone: true }, state))] : []));
  showWaiting(state);
  if (focused) [...list.children].find((n) => n.dataset.key === focused)?.focus();
}

// Which key levels count in My parses: Keys, Team and the card.
const inRange = ({ from, to }) => (r) => r.level >= (from ?? 0) && r.level <= (to ?? Infinity);

// ---- the card with older runs

const TIP_RUNS = 7;
const tip = el('div', { class: 'tip', role: 'tooltip', hidden: true });
let tipFor = null, lastState = null;

function tipContent(player, name, state, counts) {
  const boss = state.raid && player.raid?.data?.bosses.find((b) => b.name === name);
  if (boss) return [el('b', {}, name), el('p', {}, boss.percent === null ? 'No parse' : `Best ${boss.percent}, median ${boss.median ?? '–'}, ${boss.kills} logged ${boss.kills === 1 ? 'kill' : 'kills'} on ${state.raid.difficulty.name}`)];
  const runs = player.history.filter((r) => same(r.dungeon, name) && counts(r));
  const note = { loading: 'Looking for older runs…', error: 'Warcraft Logs failed, so older runs may be missing.', hidden: 'Logs hidden, only Raider.IO runs shown.' }[player.logs?.status];
  return [el('b', {}, name),
    runs.length ? el('table', {}, ...runs.slice(0, TIP_RUNS).map((r) => el('tr', {},
      el('td', { class: 'num' }, keyText(r, limitOf(name, state))),
      el('td', { class: r.timed === false ? 'bad' : '' }, r.ms && limitOf(name, state) ? timeLeft({ ...r, limit: limitOf(name, state) }) : r.timed === null ? '' : r.timed ? 'timed' : 'over time'),
      el('td', {}, r.spec ?? ''),
      el('td', {}, r.percent == null ? '' : played(otherRole(r, player), `${r.percent} parse`, { style: `color:${parseColor(r.percent)}` })),
      el('td', { class: 'quiet' }, day(r.start))))) : el('p', { class: 'quiet' }, 'No known runs'),
    runs.length > TIP_RUNS ? el('p', { class: 'quiet' }, `and ${runs.length - TIP_RUNS} older`) : null,
    note ? el('p', { class: 'quiet' }, note) : null].filter(Boolean);
}

function showTip() {
  if (tipFor?.warning) tip.replaceChildren(el('b', { class: 'bad' }, 'Leaver'), el('p', {}, tipFor.warning));
  const player = tipFor?.key && (tipFor.ranked ? (p) => p : facing)(findPlayer(lastState, tipFor.key));
  tip.hidden = !player && !tipFor?.warning;
  if (tip.hidden) return;
  if (player) tip.replaceChildren(...tipContent(player, tipFor.name, lastState, tipFor.mine ? inRange(player.range) : () => true));
  const { rect } = tipFor, { offsetWidth: w, offsetHeight: h } = tip;
  const y = rect.bottom + 6 + h <= innerHeight ? rect.bottom + 6 : rect.top - 6 - h;
  tip.style.left = `${Math.max(6, Math.min(innerWidth - w - 6, rect.left + rect.width / 2 - w / 2))}px`;
  tip.style.top = `${Math.max(6, y)}px`;
}

function point(target) {
  const warning = target?.closest?.('[data-warning]'), node = target?.closest?.('[data-dungeon]');
  tipFor = warning ? { warning: warning.dataset.warning, rect: warning.getBoundingClientRect() } : node && lastState ? { key: node.dataset.player, name: node.dataset.dungeon, ranked: Boolean(node.closest('.list')), mine: Boolean(node.closest('.numbers')), rect: node.getBoundingClientRect() } : null;
  showTip();
}

function start(show) {
  const render = (state) => { lastState = state; show(state); showTip(); };
  document.body.append(tip);
  document.addEventListener('pointerover', (e) => point(e.target));
  document.documentElement.addEventListener('pointerleave', () => point(null));
  document.addEventListener('focusin', (e) => { if (e.target.matches(':focus-visible')) point(e.target); });
  document.addEventListener('scroll', () => point(null), true);
  document.body.classList.toggle('mac', api.mac);
  api.onState(render);
  api.state().then(render);
}
