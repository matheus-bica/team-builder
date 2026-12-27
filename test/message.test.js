const test = require('node:test');
const assert = require('node:assert/strict');
const { parseMessage, parsePaste } = require('../src/message');
const { createTracker } = require('../src/tracker');

const listed = (total, hidden, ...names) => parseMessage([`LISTED\t1\t${total}\t${hidden}\t1\tMurder Row (Mythic Keystone)`,
  ...names.map((n, i) => `${i}\t${n}\tMAGE\tDAMAGER\t330\t3000\tFrost`)].join('\n'));

test('reads names whose realm contains a hyphen or apostrophe', () => {
  const [a, b] = listed(2, 0, "Zoë-Mal'Ganis", 'Bob-Azjol-Nerub').players;
  assert.deepEqual([a.name, a.realm, b.name, b.realm], ['Zoë', "Mal'Ganis", 'Bob', 'Azjol-Nerub']);
  assert.equal(listed(0, 0).region, 'us');
});

test('pasted names: drops blanks, junk and repeats', () => {
  assert.deepEqual(parsePaste('A-Stormrage\n\n hello \nA-Stormrage, B-Area52').map((p) => p.key), ['a-stormrage', 'b-area52']);
});

test('status never claims an empty or complete list it cannot prove', () => {
  const t = createTracker();
  assert.match(t.status(0).text, /Waiting for WoW/);
  t.apply(listed(0, 0), 0);
  assert.equal(t.status(1000).text, 'Listed, no applicants yet');
  t.apply(listed(5, 1, 'A-X', 'B-X', 'C-X'), 0);
  assert.equal(t.status(1000).text, '3 of 5 applicants received, 1 hidden by WoW');
  assert.match(t.status(140_000).text, /No signal from WoW for 140 s/);
  t.apply(parseMessage('CLOSED\t9\t0\t0\t1\t'), 0);
  assert.equal(t.status(999_999).level, 'idle');
});
