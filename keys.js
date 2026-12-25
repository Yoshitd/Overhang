// The shortcuts that work anywhere on the Mac: the main one, and one for each panel that was given one. No page access here.
// One change waits for the one before, so two quick ones end as the second says and nothing stays registered behind them.
import { label } from './shortcut.js';

const WHY = { taken: 'Another app uses these keys. Pick different ones.', denied: 'Shortcuts are not allowed yet. Open Permissions below.' };

/**
 * who: 'main' or a panel's id. keys: as in shortcut.js, '' for none.
 * @param mac     {allowed, register, unregister}   as the desktop API has them; allowed resolves whether shortcuts may be registered
 * @param saved   () => {who: keys}                 what the settings say, the main one first
 * @param save    (who, keys) => void
 * @param name    (who) => string                   for the middle of a sentence
 * @param onPress (who, keys) => void
 */
export function createKeys({ mac, saved, save, name, onPress }) {
  const held = new Map(), state = new Map(), registered = new Set(); // held: who has which working keys. state: 'on', 'taken' or 'denied' for the saved ones. registered: also keys macOS failed to take back
  let last = Promise.resolve();
  const inTurn = (job) => { const p = last.then(job); last = p.catch(() => {}); return p; };

  /** Goes to whoever has these keys now, so keys that were given up do nothing even when macOS still sends them. Returns whether anyone does. */
  function press(keys) { const who = [...held].find(([, k]) => k === keys)?.[0]; if (who) onPress(who, keys); return !!who; }
  /** What this one had before stays registered. change gives it up. */
  async function take(who, keys) {
    if (!(await mac.allowed().catch(() => false))) return 'denied';
    if (!registered.has(keys)) {
      if (!(await mac.register(keys, () => press(keys)).catch((e) => console.warn('shortcut:', e.message)))) return 'taken';
      registered.add(keys);
    }
    held.set(who, keys); return 'on';
  }
  return {
    press,
    of: (who) => saved()[who] ?? '',
    problem: (who) => WHY[state.get(who)] ?? '',
    /** Whether a saved shortcut only lacks the permission. */
    waiting: () => [...state.values()].includes('denied'),
    /** Registers every saved shortcut that does not work yet; one that fails stops nothing. Resolves the ones that another app turned out to have. */
    claim: () => inTurn(async () => {
      const lost = [];
      for (const [who, keys] of Object.entries(saved())) {
        if (state.get(who) === 'on') continue;
        const how = await take(who, keys); if (how === 'taken' && state.get(who) !== how) lost.push(who);
        state.set(who, how);
      }
      return lost;
    }),
    /** Resolves '' or why not. The old keys work until the new ones do. */
    change: (who, keys) => inTurn(async () => {
      const old = held.get(who), all = saved(), owner = Object.keys(all).find((w) => w !== who && all[w] === keys);
      if (owner) return `${label(keys)} already belongs to ${name(owner)}.`;
      if (keys) {
        const how = await take(who, keys);
        if (how === 'denied') return WHY.denied;
        if (how === 'taken') return `Another app uses ${label(keys)}. ${old ? `${label(old)} still works.` : 'Pick different ones.'}`;
        state.set(who, how);
      } else { held.delete(who); state.delete(who); }
      save(who, keys);
      if (old && old !== keys) await mac.unregister(old).then(() => registered.delete(old), (e) => console.warn('old shortcut:', e.message));
      return '';
    }),
  };
}
