// Which classes and specs you finished keys with, and how often those keys were timed.
const TANKS = ['Protection', 'Blood', 'Brewmaster', 'Guardian', 'Vengeance'], HEALERS = ['Holy', 'Discipline', 'Restoration', 'Mistweaver', 'Preservation'];
const ORDER = ['TANK', 'HEALER', 'DAMAGER'], BLOODLUST = ['Shaman', 'Mage', 'Hunter', 'Evoker'];
const FEW = 2; // a single run says nothing about a spec
const MANY = 40; // from this many runs on, the lowest keys are left out at first
const roleOf = (spec) => (TANKS.includes(spec) ? 'TANK' : HEALERS.includes(spec) ? 'HEALER' : 'DAMAGER');
const label = (p) => `${p.spec} ${p.class}`;
const inOrder = (list) => [...list].sort((a, b) => ORDER.indexOf(roleOf(a.spec)) - ORDER.indexOf(roleOf(b.spec)) || (label(a) < label(b) ? -1 : 1));

function tally() {
  const found = new Map();
  return {
    add(id, about, run) {
      const entry = found.get(id) ?? { ...about, tried: 0, timed: 0, best: null };
      entry.tried += 1;
      if (run.timed) { entry.timed += 1; entry.best = Math.max(entry.best ?? 0, run.level); }
      found.set(id, entry);
    },
    list: (min = 1) => [...found.values()].filter((e) => e.tried >= min).sort((a, b) => b.tried - a.tried || b.timed - a.timed || (b.best ?? 0) - (a.best ?? 0)),
  };
}

// runs: { level, timed, spec, team: the other four }. Only keys from this level up count, because low keys are nearly always timed.
function teamStats(runs, ownClass, from) {
  const known = runs.filter((r) => r.team?.length && r.timed !== null);
  if (!known.length) return null;
  const highest = Math.max(...known.map((r) => r.level)), lowest = Math.min(...known.map((r) => r.level));
  const start = Math.max(lowest, Math.min(highest, from ?? (known.length < MANY ? lowest : highest - 5)));
  const all = tally(), specs = tally(), pairs = tally(), comps = tally(), mates = tally(), lust = tally();
  for (const run of known.filter((r) => r.level >= start)) {
    all.add('all', {}, run);
    const different = new Map(run.team.map((p) => [label(p), { class: p.class, spec: p.spec, role: roleOf(p.spec) }])); // two of the same spec are still one run
    for (const [id, spec] of different) specs.add(id, spec, run);
    const dps = inOrder(run.team.filter((p) => roleOf(p.spec) === 'DAMAGER')), seen = new Set();
    dps.forEach((a, i) => dps.slice(i + 1).forEach((b) => {
      const id = `${label(a)} + ${label(b)}`;
      if (!seen.has(id)) pairs.add(id, { members: [a, b].map(({ class: c, spec }) => ({ class: c, spec })) }, run);
      seen.add(id);
    }));
    const five = inOrder([...run.team, { class: ownClass, spec: run.spec ?? '' }]).map(({ class: c, spec }) => ({ class: c, spec }));
    comps.add(five.map(label).join(), { members: five }, run);
    for (const p of run.team) mates.add(p.id, { name: p.name, realm: p.realm, class: p.class }, run);
    lust.add(five.some((p) => BLOODLUST.includes(p.class)), { has: five.some((p) => BLOODLUST.includes(p.class)) }, run);
  }
  const list = specs.list();
  return {
    known: known.length, from: start, lowest, highest, total: all.list()[0],
    specs: Object.fromEntries(ORDER.map((role) => { const those = list.filter((s) => s.role === role); return [role, { list: those.filter((s) => s.tried >= FEW).slice(0, 10), few: those.filter((s) => s.tried < FEW).length }]; })),
    pairs: pairs.list(FEW).slice(0, 6), comps: comps.list(2).slice(0, 6), mates: mates.list(FEW).slice(0, 5), lust: lust.list(),
  };
}

module.exports = { teamStats };
