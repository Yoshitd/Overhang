// What the layer is doing right now. Pure: step(state, event) returns the next state, or the same object when the event means nothing now.

/**
 * @typedef {'settings'|'routines'|'ask'} Sheet   ask: the question before a routine's commands run
 * @typedef {'edge'|'cards'|'hidden'} Rest        what is left on the screen when the person lets go
 * @typedef {{at:'setup'|'hidden'|'edge'|'out'|'glance'|'active', rest:Rest, open:Sheet|null}} Layer
 *   setup: an ordinary window, never screen sized. hidden: no window. active: takes clicks and keys.
 *   edge: a slim strip and whatever card popped out, clicks pass through. out: the pointer is at the edge, so the cards are out in one column and take clicks.
 *   glance: every card at its place, clicks pass through.
 *   open: the sheet over the command bar. It survives a loss of focus (you went to look something up), except 'ask'.
 *
 * Events: ready | toggle | away (another app is about to come forward) | show(sheet?) | peek (a panel's own keys with nothing on the screen: seen, but no mouse or keyboard) | near, far (the pointer has come to the edge, or left the cards) | open(sheet) | shut | escape | outside | blur | fault | hide | rest(rest) | setup
 */

/** Where each kind of rest leaves the layer. */
export const RESTS = { edge: 'edge', cards: 'glance', hidden: 'hidden' };

/** @returns {Layer} */
export const first = (rest = 'edge') => ({ at: 'setup', rest, open: null });

const goRest = (s) => ({ ...s, at: RESTS[s.rest], open: null });
const wake = (s, e) => ({ ...s, at: 'active', open: e.sheet ?? s.open });
const back = (s) => (s.open ? { ...s, open: null } : goRest(s));
const to = (at) => (s) => ({ ...s, at });

const RULES = {
  setup: { ready: goRest },
  hidden: { toggle: wake, show: wake, peek: (s) => ({ ...s, at: s.rest === 'edge' ? 'edge' : 'glance' }) },
  edge: { toggle: wake, show: wake, near: to('out'), hide: to('hidden') },
  out: { toggle: wake, show: wake, open: wake, far: to('edge'), escape: to('edge'), fault: to('edge'), hide: to('hidden') },
  glance: { toggle: wake, show: wake, hide: to('hidden') },
  active: {
    toggle: goRest, away: goRest, escape: back, outside: back, fault: goRest, show: wake,
    blur: (s) => ({ ...s, at: RESTS[s.rest], open: s.open === 'ask' ? null : s.open }),
    open: (s, e) => ({ ...s, open: e.sheet }), shut: (s) => (s.open ? { ...s, open: null } : s),
    hide: (s) => ({ ...s, at: 'hidden', open: null }),
  },
};
/** What is on the screen while the person has let go changes with the setting. Cards that are out belong to the edge. */
function newRest(s, e) {
  const rest = Object.hasOwn(RESTS, e.rest) ? e.rest : 'edge', now = s.at === 'out' ? 'edge' : s.at;
  return { ...s, rest, at: ['edge', 'glance'].includes(now) && now !== RESTS[rest] ? RESTS[rest] : s.at };
}
const ALWAYS = { rest: newRest, setup: (s) => ({ ...s, at: 'setup', open: null }) };

export const step = (state, event) => (RULES[state.at][event.type] ?? ALWAYS[event.type])?.(state, event) ?? state;

/**
 * What the window must be for a state. shape: small for setup, the whole screen, or only the column of cards at its left edge. grab: takes clicks.
 * The whole screen and grab together happen in one state only, the one the person asked for with the shortcut.
 */
const WINDOWS = {
  setup: { shown: true, shape: 'small', grab: true },
  hidden: { shown: false, shape: 'screen', grab: false },
  edge: { shown: true, shape: 'column', grab: false }, // as wide as when the cards are out, so the pointer that comes and goes never changes its size
  out: { shown: true, shape: 'column', grab: true },
  glance: { shown: true, shape: 'screen', grab: false },
  active: { shown: true, shape: 'screen', grab: true },
};
export const windowFor = (s) => WINDOWS[s.at];
