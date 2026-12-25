// Which cards come out by themselves. Pure: what needs the person, and for how long that may be in the way.

/** After this long what was last said no longer tells how things are. */
export const OLD = 10 * 60_000;
/** An agent's card nobody has written to for ten minutes no longer says how things are. */
export const isOld = (card, now = Date.now()) => now - Date.parse(card.at) > OLD;

/**
 * @typedef {{id:string, key:string}} Alert   id: the panel. key: what it is about, so that the same thing pops once
 * What needs the person now: timers that rang, agents that ask, servers that are down.
 * @returns {Alert[]}
 */
export const alerts = ({ timers = [], cards = [], servers = [] }, now = Date.now()) => [
  ...timers.filter((t) => t.rung).map((t) => ({ id: 'timers', key: t.id })),
  ...cards.filter((c) => c.tone === 'needs-you' && !isOld(c, now)).map((c) => ({ id: 'cards', key: c.app })),
  ...servers.filter((s) => !s.ok).map((s) => ({ id: 'servers', key: s.id })),
];

/** A key pops its card once, for a while, and again only after it was gone. One panel does not pop twice within two minutes: what comes sooner waits, unless the card is still out. */
export function createPops({ show = 10_000, again = 120_000 } = {}) {
  const name = (a) => `${a.id} ${a.key}`, out = new Map(), last = new Map(); // out: panel to when it goes back in. last: panel to when it last popped
  let seen = new Set();
  return {
    /** The panels whose card is out now. */
    update(all, now) {
      for (const [id, until] of out) if (now >= until) out.delete(id);
      seen = new Set(all.map(name).filter((n) => seen.has(n)));
      for (const a of all) {
        if (seen.has(name(a)) || !out.has(a.id) && now - (last.get(a.id) ?? -Infinity) < again) continue;
        seen.add(name(a)); out.set(a.id, now + show); last.set(a.id, now);
      }
      return new Set(out.keys());
    },
    /** The person asked for this card. It does not hold back what the panel itself has to say. */
    pop(id, now) { out.set(id, now + show); },
    /** The person sees everything, or nothing: no card is out, and what is the matter now counts as seen. */
    clear(all = []) { out.clear(); seen = new Set(all.map(name)); return new Set(); },
  };
}
