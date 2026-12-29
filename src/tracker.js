// The current applicant list, and an honest sentence about how complete it is.
const SILENCE = 135_000; // the addon resends at least every minute while listed
const LINGER = 15_000; // how long someone who left stays in the list

function createTracker() {
  let current = { kind: null, total: 0, hidden: 0, region: null, activity: null, difficulty: 0, teamSize: 0, team: [], left: [], players: [] };
  let lastAt = 0;
  const goneAt = new Map(); // key -> when they left. The addon keeps sending them, so the app remembers who is done
  return {
    get current() { return current; },
    get everyone() { return [...current.players, ...current.left]; },
    apply(message, now) {
      current = message; lastAt = now;
      if (message.kind === 'CLOSED') goneAt.clear();
      for (const p of message.players) goneAt.delete(p.key); // applied again
      for (const p of message.left) if (!goneAt.has(p.key)) goneAt.set(p.key, now);
    },
    // open: the player whose page is open, who stays until it closes
    leftAt(now, open) { return current.left.filter((p) => p.key === open || now - goneAt.get(p.key) < LINGER); },
    clearLeft() { for (const p of current.left) goneAt.set(p.key, -Infinity); },
    paste(players, now) {
      current = { ...current, kind: 'PASTE', total: players.length, hidden: 0, players, team: [], left: [], teamSize: 0 };
      lastAt = now;
    },
    status(now) {
      const { kind, total, hidden, players } = current, got = players.length;
      if (!kind) return { level: 'idle', text: 'Waiting for WoW', hint: 'List your key in the Group Finder. If it is already listed, applicants can take up to a minute. To test the connection, type /tb test in the game. If that does nothing, type /tb pictures and try again.' };
      if (kind === 'CLOSED') return { level: 'idle', text: 'Your group is not listed', hint: 'List your key in the Group Finder, and applicants show up here by themselves.' };
      if (kind === 'TEST') return { level: 'ok', text: `Test worked: ${got} made-up names received.` };
      if (kind === 'PASTE') return { level: 'ok', text: `${got} pasted ${got === 1 ? 'name' : 'names'}` };
      if (now - lastAt > SILENCE) {
        return { level: 'error', text: `No signal from WoW for ${Math.round((now - lastAt) / 1000)} s. This list may be out of date.` };
      }
      if (got < total) {
        return { level: 'warn', text: `${got} of ${total} applicants received${hidden ? `, ${hidden} hidden by WoW` : ''}` };
      }
      return got ? { level: 'ok', text: `${got} ${got === 1 ? 'applicant' : 'applicants'}` } : { level: 'ok', text: 'Listed, no applicants right now', hint: 'They show up here as soon as they apply.' };
    },
  };
}

module.exports = { createTracker };
