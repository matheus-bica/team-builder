// The filters above the list of applicants.
const SPECS = {
  WARRIOR: ['Warrior', 'Arms', 'Fury', 'Protection'], PALADIN: ['Paladin', 'Holy', 'Protection', 'Retribution'], HUNTER: ['Hunter', 'Beast Mastery', 'Marksmanship', 'Survival'],
  ROGUE: ['Rogue', 'Assassination', 'Outlaw', 'Subtlety'], PRIEST: ['Priest', 'Discipline', 'Holy', 'Shadow'], DEATHKNIGHT: ['Death Knight', 'Blood', 'Frost', 'Unholy'],
  SHAMAN: ['Shaman', 'Elemental', 'Enhancement', 'Restoration'], MAGE: ['Mage', 'Arcane', 'Fire', 'Frost'], WARLOCK: ['Warlock', 'Affliction', 'Demonology', 'Destruction'],
  MONK: ['Monk', 'Brewmaster', 'Mistweaver', 'Windwalker'], DRUID: ['Druid', 'Balance', 'Feral', 'Guardian', 'Restoration'],
  DEMONHUNTER: ['Demon Hunter', 'Devourer', 'Havoc', 'Vengeance'], EVOKER: ['Evoker', 'Augmentation', 'Devastation', 'Preservation'],
}; // shortcut: English spec names, map them by spec ID if the game runs in another language
const picker = $('.picker'), classes = $('#classes');
const flip = (list, value) => (list.includes(value) ? list.filter((v) => v !== value) : [...list, value]);
picker.append(...Object.entries(SPECS).map(([id, [name, ...specs]]) => el('div', { style: classStyle({ class: id }) },
  ...[name, ...specs].map((text, i) => el('button', { 'data-class': i ? `${id} ${text}` : id }, text)))));
document.querySelectorAll('[data-role]').forEach((b) => { const icon = roleIcon(b.dataset.role); icon.setAttribute('aria-hidden', 'true'); b.prepend(icon); b.append(el('small', {})); b.onclick = () => api.setFilter({ ...lastState.filter, roles: flip(lastState.filter.roles, b.dataset.role) }); });
picker.onclick = (e) => { const id = e.target.dataset.class; if (id) api.setFilter({ ...lastState.filter, classes: flip(lastState.filter.classes, id) }); };
const openPicker = (open) => { picker.hidden = !open; classes.setAttribute('aria-expanded', open); };
classes.onclick = () => openPicker(picker.hidden);
$('.list').onkeydown = (e) => { if (e.key === 'Escape' && !picker.hidden) { openPicker(false); classes.focus(); } };
// Shorter rows. Only the look changes, so it is remembered here and not in the settings.
const slim = (on) => { document.body.classList.toggle('slim', on); $('#slim').setAttribute('aria-pressed', on); };
slim(localStorage.slim === '1');
$('#slim').onclick = () => { localStorage.slim = localStorage.slim === '1' ? '' : '1'; slim(localStorage.slim === '1'); };
// Without a known key level, start from the best key anyone did here.
const step = (by) => api.setKey(lastState.target ? lastState.target + by : Math.max(10, ...lastState.players.map((p) => p.bestHere?.level ?? 0)));
$('#lower').onclick = () => step(-1);
$('#higher').onclick = () => step(1);

function showFilters({ filter, target, keyKnown, dungeon, players }) {
  for (const b of document.querySelectorAll('[data-role]')) b.lastChild.textContent = players.filter((p) => p.role === b.dataset.role).length;
  // Only what applied can be chosen, and what is already chosen.
  const there = new Set([...players.flatMap((p) => [p.class, `${p.class} ${specOf(p)}`]), ...filter.classes.flatMap((c) => [c, c.split(' ')[0]])]);
  for (const b of picker.querySelectorAll('button')) b.hidden = !there.has(b.dataset.class);
  for (const line of picker.children) line.hidden = line.firstChild.hidden;
  classes.disabled = !there.size;
  if (classes.disabled) openPicker(false);
  for (const b of document.querySelectorAll('[data-role], [data-class]')) b.setAttribute('aria-pressed', filter.roles.includes(b.dataset.role) || filter.classes.includes(b.dataset.class));
  const names = filter.classes.map((c) => { const [id, ...spec] = c.split(' '); return `${spec.join(' ')} ${SPECS[id][0]}`.trim(); });
  classes.textContent = names.length > 2 ? `${names.length} classes or specs` : names.join(', ') || 'Class or spec';
  classes.title = names.join(', ') || 'Show only some classes or specs, from those who applied';
  classes.setAttribute('aria-pressed', names.length > 0);
  $('#yourkey').hidden = !dungeon;
  $('#yourkey').classList.toggle('known', keyKnown);
  $('#lower').hidden = $('#higher').hidden = keyKnown;
  $('#target').textContent = keyKnown ? `Your key +${target}` : target ? `Key +${target}` : 'Set key';
  $('#yourkey').title = keyKnown ? 'Applicants are compared with this level' : 'WoW did not tell the level, for example because it is someone else’s key. Set it here to compare applicants with it';
}
