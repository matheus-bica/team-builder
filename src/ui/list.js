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
document.querySelectorAll('[data-role]').forEach((b) => { b.onclick = () => api.setFilter({ ...lastState.filter, roles: flip(lastState.filter.roles, b.dataset.role) }); });
picker.onclick = (e) => { const id = e.target.dataset.class; if (id) api.setFilter({ ...lastState.filter, classes: flip(lastState.filter.classes, id) }); };
classes.onclick = () => {
  picker.hidden = !picker.hidden;
  $('.rows').hidden = !picker.hidden;
  document.body.classList.toggle('picking', !picker.hidden);
  classes.setAttribute('aria-expanded', !picker.hidden);
};
// Without a known key level, start from the best key anyone did here.
const step = (by) => api.setKey(lastState.target ? lastState.target + by : Math.max(10, ...lastState.players.map((p) => p.bestHere?.level ?? 0)));
$('#lower').onclick = () => step(-1);
$('#higher').onclick = () => step(1);

function showFilters({ filter, target, dungeon }) {
  for (const b of document.querySelectorAll('[data-role], [data-class]')) b.setAttribute('aria-pressed', filter.roles.includes(b.dataset.role) || filter.classes.includes(b.dataset.class));
  const names = filter.classes.map((c) => { const [id, ...spec] = c.split(' '); return `${spec.join(' ')} ${SPECS[id][0]}`.trim(); });
  classes.textContent = names.length > 2 ? `${names.length} classes or specs` : names.join(', ') || 'Class or spec';
  classes.setAttribute('aria-pressed', names.length > 0);
  $('#yourkey').hidden = !dungeon;
  $('#target').textContent = target ? `Your key +${target}` : 'Set key level';
}
