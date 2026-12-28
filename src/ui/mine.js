// My parses.
$('#add').onclick = () => {
  $('#addform').hidden = !$('#addform').hidden;
  $('#add').setAttribute('aria-expanded', !$('#addform').hidden);
  if (!$('#addform').hidden) $('#newname').focus();
};
$('#addform').onsubmit = async (e) => {
  e.preventDefault();
  const added = await api.addCharacter($('#newname').value);
  $('#problem').textContent = added ? '' : 'Write it as Name-Realm.';
  if (added) { $('#newname').value = ''; $('#add').click(); }
};

const parseCell = (log, note) => (log ? el('td', {}, el('span', { class: 'num', style: `color:${parseColor(log.percent)}` }, String(log.percent)), el('small', {}, note)) : null);

function keysTable(me, state) {
  const best = me.rio?.data?.best ?? [];
  const missing = () => el('td', {}, !state.settings.hasKey ? el('span', { class: 'quiet' }, 'logs off') : gap(me.logs ?? me.wcl, 'no logs') ?? el('span', { class: 'quiet' }, '–'));
  return el('table', {},
    el('thead', {}, el('tr', {}, ...['Dungeon', 'Best key', 'Top key parse', 'Best parse', me.healing ? 'HPS' : 'DPS', 'Timed at top'].map((text) => el('th', { scope: 'col' }, text)))),
    el('tbody', {}, ...state.dungeons.map((d) => {
      const run = best.find((r) => same(r.dungeon, d.name)), logs = me.history.filter((r) => same(r.dungeon, d.name) && r.percent != null);
      const [top] = [...logs].sort((a, b) => b.level - a.level || b.percent - a.percent), [high] = [...logs].sort((a, b) => b.percent - a.percent || b.level - a.level);
      const log = me.logs?.data?.list.find((l) => same(l.dungeon, d.name)); // highest key first
      const record = me.record.find((r) => same(r.dungeon, d.name));
      return el('tr', { ...older(me, d.name), onclick: () => api.select(me.key, d.name) },
        el('th', { scope: 'row' }, el('span', {}, d.icon ? picture(d.icon) : null, el('button', { class: 'link' }, d.name))),
        el('td', {}, ...(run ? [el('span', { class: `num ${run.timed ? '' : 'quiet'}` }, `+${run.level}`), el('small', {}, timeLeft(run))] : [gap(me.rio, 'no profile') ?? el('span', { class: 'quiet' }, 'no run')])),
        parseCell(top, `at +${top?.level}`) ?? missing(), parseCell(high, `at +${high?.level}`) ?? missing(),
        el('td', {}, el('span', { class: 'num' }, log?.amount == null ? '–' : compact.format(log.amount)), log?.amount == null ? null : el('small', {}, `at +${log.level}`)),
        el('td', {}, record ? el('span', {}, `${record.timed} of ${record.tried}`) : '–', record ? el('small', {}, `${record.spec} +${record.level}`) : null));
    })));
}

function raidTable(raid, state) {
  return el('table', {},
    el('thead', {}, el('tr', {}, el('th', { scope: 'col' }, raid.name), ...raid.levels.map((l) => el('th', { scope: 'col' }, l.name, l.killed ? el('small', {}, `${l.killed} of ${raid.bosses.length} killed`) : null)))),
    el('tbody', {}, ...raid.bosses.map((name, i) => el('tr', {}, el('th', { scope: 'row' }, name),
      ...raid.levels.map(({ found }) => {
        const boss = found?.data?.bosses[i];
        if (!boss) return el('td', {}, found?.status === 'none' ? el('span', { class: 'quiet' }, '–') : state.settings.hasKey ? gap(found, '–') : el('span', { class: 'quiet' }, 'logs off'));
        return el('td', { title: boss.kills ? `Median parse ${boss.median ?? '–'}` : null },
          boss.percent === null ? el('span', { class: 'quiet' }, '–') : el('span', { class: 'num', style: `color:${parseColor(boss.percent)}` }, String(boss.percent)),
          boss.kills ? el('small', {}, `${boss.kills} ${boss.kills === 1 ? 'kill' : 'kills'}`) : null);
      })))));
}

// ---- who you time keys with

const member = ({ class: name, spec }) => el('span', { class: 'member', style: classStyle({ class: name.replace(/ /g, '').toUpperCase() }) }, `${spec} ${name}`);
const rate = ({ timed, tried, best }) => [
  el('td', {}, el('b', { class: verdict({ timed, tried }) }, `${timed} of ${tried}`), el('i', { class: 'rate', style: `--rate:${Math.round(100 * timed / tried)}%` })),
  el('td', { class: 'num' }, best ? `+${best}` : '–')];
const rateTable = (title, list, name, note) => el('section', {}, el('h3', {}, title), list.length ? el('table', { class: 'rates' },
  el('thead', {}, el('tr', {}, ...['', 'Timed', 'Best'].map((text) => el('th', { scope: 'col' }, text)))),
  el('tbody', {}, ...list.map((entry) => el('tr', {}, el('th', { scope: 'row' }, name(entry)), ...rate(entry))))) : null, note ? el('p', { class: 'quiet' }, note) : null);

function teamTab(me) {
  const { teams } = me;
  if (!teams) {
    const why = me.teamsState === 'loading' ? 'Loading who you played with…' : me.teamsState === 'error' ? 'Raider.IO did not answer. Press Refresh to try again.' : 'No finished keys yet this season.';
    return [el('p', { class: 'empty' }, why)];
  }
  const { known, from, lowest, highest, total, specs, pairs, comps, mates, lust } = teams;
  const step = (text, to, about) => el('button', { 'aria-label': about, disabled: to < lowest || to > highest, onclick: () => api.setTeamsFrom(to) }, text);
  const names = { TANK: 'Tanks', HEALER: 'Healers', DAMAGER: 'DPS' }, members = (entry) => el('span', { class: 'members' }, ...entry.members.map(member));
  const [withLust, without] = [true, false].map((has) => lust.find((l) => l.has === has));
  return [
    el('div', { class: 'title' }, el('p', { class: 'reliability' }, el('b', {}, `${total.timed} of ${total.tried} timed`), ` (${Math.round(100 * total.timed / total.tried)}%)`,
      el('small', { class: 'quiet' }, `The ${known} keys saved so far, from your best and latest runs on Raider.IO. Each Refresh adds your new ones.`)),
      lowest === highest ? el('span', { class: 'quiet' }, `All saved keys are +${highest}`) : el('span', { class: 'key', title: 'Low keys are nearly always timed, so they hide what works' }, step('−', from - 1, 'Include lower keys'), `Keys +${from} and up`, step('+', from + 1, 'Only higher keys'))),
    el('div', { class: 'pairs' }, ...['HEALER', 'DAMAGER', 'TANK'].filter((role) => specs[role].list.length || specs[role].few).map((role) => rateTable(names[role], specs[role].list, member,
      specs[role].few ? `${specs[role].list.length ? 'And ' : ''}${specs[role].few} ${specs[role].few === 1 ? 'spec' : 'specs'} with only 1 run` : null))),
    comps.length ? rateTable('Teams you played more than once', comps, members) : rateTable('Teams', [], members, 'No team of the same five specs more than once at these levels.'),
    pairs.length ? rateTable('DPS pairs', pairs, members) : null,
    withLust && without ? rateTable('Bloodlust', [withLust, without], ({ has }) => (has ? 'Someone in the team has it' : 'Nobody has it')) : null,
    mates.length ? rateTable('Teammates', mates, (m) => el('span', { class: 'member', title: m.realm, style: classStyle({ class: m.class.replace(/ /g, '').toUpperCase() }) }, m.name)) : null,
  ].filter(Boolean);
}

let mineTab = 'Keys';
const mineTabs = (raids) => el('div', { class: 'steps' }, ...['Keys', 'Team', ...(raids ? ['Raids'] : [])].map((name) => el('button', { 'aria-pressed': mineTab === name, onclick: () => { mineTab = name; showMine(lastState); } }, name)));

function numbers(me, state) {
  const data = me.rio?.data, others = otherScores(me);
  return [
    el('header', { class: 'person', style: classStyle(me) }, portrait(me),
      el('div', { class: 'who' }, el('h1', {}, me.name), el('div', { class: 'quiet' }, [data?.realm ?? me.realm, specOf(me)].filter(Boolean).join(', ')),
        el('button', { class: 'link', onclick: () => api.removeCharacter() }, 'Remove from this list'),
        me.minutesOld == null ? null : el('span', { class: 'quiet age' }, me.minutesOld < 1 ? 'Updated just now' : `Updated ${me.minutesOld < 60 ? `${me.minutesOld} min` : me.minutesOld < 1440 ? `${Math.floor(me.minutesOld / 60)} h` : `${Math.floor(me.minutesOld / 1440)} days`} ago`)),
      el('div', { class: 'total' }, el('div', { class: 'num', style: scoreStyle(me) }, data?.score ? String(Math.round(data.score)) : '–'),
        el('div', { class: 'quiet' }, 'Mythic+ score'), ...others.map(([value, text]) => el('div', { class: 'quiet' }, `${value} ${text}`)))),
    me.rio?.status === 'none' ? el('p', { class: 'bad' }, 'Raider.IO does not know this character. Check the spelling of the name and realm.') : null,
    me.logs?.status === 'hidden' ? el('p', { class: 'warning' }, 'Your logs are hidden on Warcraft Logs, so this app cannot read them. Make the character visible there to see your parses.') : null,
    mineTabs(state.settings.raids),
    ...(mineTab === 'Keys' ? [keysTable(me, state)] : mineTab === 'Team' ? teamTab(me) : me.raids.length ? [el('p', { class: 'quiet' }, `Best ${me.healing ? 'healing' : 'damage'} parse and number of logged kills on each difficulty.`), ...me.raids.map((r) => raidTable(r, state))] : [el('p', { class: 'quiet' }, 'The list of raids has not loaded yet.')]),
  ].filter(Boolean);
}

function showMine(state) {
  const me = facing(state.me);
  $('#characters').replaceChildren(...state.characters.map((c) => el('button', { 'aria-pressed': c.current, style: classStyle(c), title: c.realm, onclick: () => api.setMine(c.key) }, c.name)));
  $('#kind').replaceChildren(...(me ? [viewSwitch(me)] : []));
  $('.numbers').replaceChildren(...(me ? numbers(me, state) : [el('p', { class: 'empty' }, 'Log in to WoW with the addon on and your character shows up here, or add one by name.')]));
}
