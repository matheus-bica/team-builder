// Everything about one player.
// +17 with one to three small pluses for how far the timer was beaten, like Raider.IO shows it.
const level = (run, player, name) => el(run.url ? 'button' : 'span', {
  class: `level num ${run.timed ? '' : 'late'}`, 'aria-label': `+${run.level}${run.url ? ', open this run on Raider.IO' : ''}`, ...older(player, name), onclick: run.url ? () => api.open(run.url) : null,
}, String(run.level), el('sup', {}, '+'.repeat(run.upgrades)));

function timer(run) {
  return el('div', { class: `timer ${run.timed ? '' : 'bad'}`, title: `${clock(run.ms)} of ${clock(run.limit)}` }, timeLeft(run),
    el('i', { style: `--used:${Math.min(100, Math.round(100 * run.ms / run.limit))}%;--fill:${run.timed ? 'var(--quiet)' : 'var(--bad)'}` }));
}

// "Guardian +17, 2 of 2 timed" for every spec they played in this dungeon.
// Too few runs say nothing, so they stay without a colour.
const verdict = ({ timed, tried }) => (tried < 3 ? '' : timed === tried ? 'good' : timed * 2 < tried ? 'bad' : '');

function specs(player, name) {
  const list = player.record.filter((r) => same(r.dungeon, name));
  if (!list.length) return null;
  return el('div', { class: 'specs' }, ...list.map((r) => el('span', { title: 'Finished runs at the highest level they did as this spec' },
    `${r.spec} +${r.level} `, el('b', { class: verdict(r) }, `${r.timed} of ${r.tried} timed`))));
}

// Which dungeons are unfolded. All are folded at first.
const unfolded = new Map();
const isOpen = (player, name) => unfolded.get(`${player.key} ${name}`) ?? false;

// DPS or HPS with its parse, like Warcraft Logs shows it: 351.8K (66)
const withParse = (log, player) => el('span', {}, el('span', { class: 'num' }, log.amount == null ? '–' : compact.format(log.amount)), log.percent == null ? null : ' ', log.percent == null ? null : played(otherRole(log, player), `(${log.percent})`, { style: `color:${parseColor(log.percent)}` }));

// Opens one tab of the log on Warcraft Logs, which costs no points.
const onSite = (log, text, tab) => el('button', { class: 'link', title: 'Open on Warcraft Logs, in the browser', onclick: () => api.open(`${log.url}&type=${tab}`) }, text);

// The list only asks for the logs of the listed dungeon.
const notAsked = ({ logs }, name, state) => state.settings.hasKey && logs?.data?.all === false && !logs.data.dungeons.some((d) => same(d, name));

// Loads the logs of these dungeons, 1 point each. Only the ones you pressed show that they are loading.
const pressed = new Set();
const isLoading = (player, name) => Boolean(player.logs.busy) && pressed.has(`${player.key} ${name}`);
function load(player, names) {
  for (const name of names) pressed.add(`${player.key} ${name}`);
  api.logs(player.key, names);
}

function noLogs(player, name, state) {
  const { wcl, logs } = player;
  if (!state.settings.hasKey) return el('span', { class: 'quiet' }, 'logs off');
  if (notAsked(player, name, state)) {
    const busy = isLoading(player, name);
    return el('button', { class: 'load', title: 'Costs 1 Warcraft Logs point', 'aria-label': `Load logs of ${name}`, disabled: busy, onclick: (e) => { e.stopPropagation(); load(player, [name]); } }, busy ? '…' : 'Load');
  }
  return gap(logs ?? wcl, 'no logs') ?? el('span', { class: 'quiet' }, 'no log');
}

function loadAll(player, dungeons, state) {
  const names = dungeons.map((d) => d.name).filter((name) => notAsked(player, name, state)), busy = names.some((name) => isLoading(player, name));
  if (!names.length) return null;
  return el('button', { class: 'load', id: 'load-all', title: 'Top numbers, parses and logged runs of every dungeon', disabled: busy, onclick: () => load(player, names) }, busy ? 'Loading…' : `Load all (${names.length} ${names.length === 1 ? 'point' : 'points'})`);
}

// One line per dungeon. A click unfolds its runs, with links to their kicks and deaths.
function dungeonTable(player, dungeons, state) {
  const unit = player.healing ? 'HPS' : 'DPS', { rio } = player;
  const cell = (main, note) => el('td', {}, main, note ? el('small', {}, note) : null);
  const time = (ms) => el('span', { class: 'num' }, ms ? clock(ms) : '–');
  const score = (n) => el('span', { class: 'num' }, n ? n.toFixed(1) : '–');
  const key = (run, name, swap) => played(swap, keyText(run, run.limit ?? limitOf(name, state)), { kind: run.timed === false ? 'quiet' : '' });
  const lines = ({ name, icon }) => {
    const logs = (player.logs?.data?.list ?? []).filter((l) => same(l.dungeon, name)), history = player.history.filter((r) => same(r.dungeon, name));
    const { run: best, late, log } = player.keys.find((k) => same(k.dungeon, name)) ?? {}, swap = otherRole(best, player), logSwap = otherRole(log, player), open = isOpen(player, name);
    const missing = notAsked(player, name, state);
    const toggle = () => { unfolded.set(`${player.key} ${name}`, !open); keepFocus(() => showPlayer(lastState)); };
    const runs = [...logs, ...history.filter((r) => r.percent === undefined).map((r) => ({ ...r, date: r.start }))].sort((a, b) => b.level - a.level || b.date - a.date);
    return [
      el('tr', { class: `dungeon ${name === state.dungeon ? 'here' : ''}`, 'data-at': name, onclick: toggle },
        el('th', { scope: 'row' }, el('button', { 'aria-expanded': String(open) }, el('i', {}), icon ? picture(icon) : null, name)),
        ...(best ? [cell(key(best, name, swap), best.spec && swap ? asRole(swap, best.spec) : best.spec), cell(score(best.score ?? log?.score)), cell(time(best.ms), best.ms ? timeLeft(best) : null)]
          : [cell(gap(rio, 'no profile') ?? el('span', { class: 'quiet' }, late ? 'none in time' : 'no run')), cell(null), cell(null)]),
        log ? cell(withParse(log, player), logSwap ? asRole(logSwap, `at +${log.level} ${logSwap.text}`) : `at +${log.level} ${log.spec ?? ''}`) : cell(noLogs(player, name, state), best && !missing && player.logs?.status === 'ok' ? `at +${best.level}` : null),
        cell(el('span', { class: 'num' }, history.length ? String(history.length) : '–'))),
      ...(!open ? [] : !runs.length ? [el('tr', { class: 'run' }, el('td', { colspan: 6, class: 'quiet' }, 'No known runs in this dungeon this season.'))] : [
        ...runs.map((r) => el('tr', { class: 'run' }, el('th', { scope: 'row' }, [day(r.date), r.spec].filter(Boolean).join(', ')),
          cell(key(r, name)), cell(score(r.score)), cell(time(r.ms), r.timed == null ? null : r.timed ? 'timed' : 'over time'), cell(r.code ? withParse(r, player) : el('span', { class: 'quiet' }, missing ? 'not loaded' : 'no log')),
          cell(r.code ? el('span', { class: 'sitelinks' }, onSite(r, 'Kicks', 'interrupts'), onSite(r, 'Deaths', 'deaths')) : null))),
        ...(player.record.some((r) => same(r.dungeon, name)) ? [el('tr', { class: 'run' }, el('td', { colspan: 6 }, specs(player, name)))] : [])]),
    ];
  };
  return el('table', { class: 'dungeons' },
    el('thead', {}, el('tr', {}, ...[['Dungeon'], ['Level', 'Their best key and the spec they played'], ['Score', 'Mythic+ score of that key'], ['Duration'], [`${unit} (parse)`, `From the log of their best key. The parse compares them with the same spec and key level`], ['Runs', 'Finished runs this season that Raider.IO or Warcraft Logs know']].map(([text, title]) => el('th', { scope: 'col', title }, text)))),
    el('tbody', {}, ...dungeons.flatMap(lines)));
}

function reliability(player) {
  const tried = player.record.reduce((n, r) => n + r.tried, 0), timed = player.record.reduce((n, r) => n + r.timed, 0);
  if (!tried) return null;
  return el('p', { class: 'reliability', },
    el('b', { class: verdict({ timed, tried }) }, `${timed} of ${tried} timed`), ` (${Math.round(100 * timed / tried)}%) at their top level in each dungeon and spec.`,
    el('small', { class: 'quiet' }, 'Finished runs only. Abandoned keys are not public.'));
}

function togetherSection(player, icon) {
  const list = player.together, known = withYou(player);
  if (!known) return null;
  return el('section', { class: 'together' }, el('h3', {}, known),
    el('div', { class: 'runs recent' }, ...list.slice(0, 10).map((r) => el('div', {}, icon(r.dungeon), el('span', {}, r.dungeon), el('span', { class: `level num ${r.timed ? '' : 'late'}` }, String(r.level)),
      el('span', { class: r.timed === false ? 'bad' : 'quiet' }, r.timed ? 'timed' : r.timed === false ? 'over time' : 'time unknown'),
      el('span', { class: 'when' }, el('span', { class: 'quiet' }, `${day(r.start)}, you on ${r.as}`), r.url ? el('button', { class: 'link', onclick: () => api.open(r.url) }, 'Open run') : null)))),
    list.length > 10 ? el('p', { class: 'quiet' }, `and ${list.length - 10} older`) : null);
}

function raidSection(player, state) {
  const { raid } = player, { bosses } = state.raid;
  return el('section', { class: 'raid' }, el('h3', {}, `${state.raid.name}, ${state.raid.difficulty.name}, ${player.healing ? 'healing' : 'damage'} parses`),
    player.progress ? el('p', { class: 'quiet' }, `${player.progress.killed} of ${player.progress.total} bosses killed on ${state.raid.difficulty.name}`) : null,
    !state.settings.hasKey ? el('p', { class: 'quiet' }, 'logs off') : gap(raid, 'No public logs in this raid at this difficulty.')
      ?? el('div', { class: 'bosses' }, ...bosses.map((name) => {
        const b = raid.data.bosses.find((x) => x.name === name);
        return el('div', { 'data-at': name, style: `--parse:${parseColor(b.percent ?? 0)}` }, el('span', {}, name),
          el('span', { class: `num ${b.percent === null ? 'quiet' : 'percent'}` }, b.percent === null ? '–' : String(b.percent)),
          el('span', { class: 'quiet' }, b.percent === null ? 'no parse' : `median ${b.median ?? '–'}, ${b.kills} ${b.kills === 1 ? 'kill' : 'kills'}`));
      })));
}

function detail(player, state) {
  const { rio, wcl, logs } = player, data = rio?.data, slug = data?.slug;
  const dungeons = state.dungeons.length ? state.dungeons : (data?.best ?? []).map((r) => ({ name: r.dungeon }));
  const icon = (name) => { const d = dungeons.find((x) => same(x.name, name)); return d?.icon ? picture(d.icon) : el('span'); };
  const listed = dungeons.find((d) => d.name === state.dungeon);
  const problems = new Set([rio, wcl, logs, player.raid].filter((x) => x?.status === 'error' || x?.stale).map((x) => (x.stale ? `Refresh failed, showing earlier data. ${x.stale}` : x.message)));
  const score = scoreOf(player);
  const busy = [rio, wcl, logs, player.raid].some((x) => x?.busy || x?.status === 'loading');
  return el('div', { style: classStyle(player) },
    el('header', { class: 'person' }, portrait(player),
      el('div', { class: 'who' }, el('h1', {}, player.name),
        el('div', { class: 'quiet' }, [data?.realm ?? player.realm, data?.race, specOf(player), player.ilvl ? `item level ${player.ilvl}` : ''].filter(Boolean).join(', ')),
        RACIALS[data?.race] ? el('div', { class: 'racial' }, RACIALS[data.race]) : null,
        REASONS[player.status] ? el('div', { class: 'reason' }, `Application: ${REASONS[player.status]}`) : null),
      el('div', { class: 'total' }, el('div', { class: 'num', style: scoreStyle(player) }, score ? String(Math.round(score)) : '–'), el('div', { class: 'quiet' }, 'Mythic+ score'), ...otherScores(player).map(([value, text, strong]) => el('div', { class: strong ? 'racial' : 'quiet' }, el('b', {}, value), ` ${text}`)))),
    el('div', { class: 'links' },
      el('button', { id: 'refresh-player', title: 'Asks again for this player, even when the logs are new. Costs 1 Warcraft Logs point per loaded dungeon.', onclick: () => api.refreshPlayer(player.key), disabled: busy }, busy ? 'Refreshing…' : `Refresh ${player.name}`),
      el('button', { title: 'For /w in the game', onclick: async (e) => { const b = e.target; await api.copyName(player.key); b.textContent = 'Copied'; } }, `Copy ${player.name}-${player.realm}`),
      ...(data ? [
      el('button', { onclick: () => api.open(data.url) }, 'Raider.IO'),
      el('button', { onclick: () => api.open(`https://www.warcraftlogs.com/character/${state.region}/${slug}/${encodeURIComponent(player.name.toLowerCase())}`) }, 'Warcraft Logs')] : []),
      state.settings.hasKey ? viewSwitch(player) : null),
    ...[...problems].map((text) => el('p', { class: 'bad' }, text)),
    rio?.status === 'none' ? el('p', { class: 'quiet' }, 'Raider.IO has no profile for this character.') : null,
    player.leaver ? el('p', { class: 'warning' }, LEAVER) : null,
    [wcl, logs, player.raid].some((x) => x?.status === 'hidden') ? el('p', { class: 'warning' }, 'This player hides their logs on Warcraft Logs, so their parses cannot be checked.') : null,
    state.raid ? raidSection(player, state) : null,
    reliability(player),
    togetherSection(player, icon),
    el('div', { class: 'title' }, el('h3', {}, 'Dungeons this season', el('small', { class: 'quiet' }, 'Click a dungeon for its runs. Kicks and Deaths open the log in your browser.')), loadAll(player, dungeons, state)),
    dungeonTable(player, listed ? [listed, ...dungeons.filter((d) => d !== listed)] : dungeons, state),
    data?.recent.length ? el('h3', {}, 'Latest runs') : null,
    data?.recent.length ? el('div', { class: 'runs recent' }, ...data.recent.map((r) => el('div', {}, icon(r.dungeon), el('span', older(player, r.dungeon), r.dungeon), level(r, player, r.dungeon), timer(r), el('span', { class: 'quiet' }, day(r.date))))) : null);
}
