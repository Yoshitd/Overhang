// The only code that touches the window. Its rule: a screen sized window lets clicks through unless the person asked for it, one that takes clicks because the pointer is there is only as wide as the cards,
// and whatever goes wrong ends with clicks going through. Letting go never waits for anything.

const SETUP = { width: 660, height: 640 };
/** How wide the window is at the edge, with or without the cards: the strip, a card and the room around it. app.css knows the same number. */
const COLUMN = 400;
const area = (r) => (r && [r.x, r.y, r.width, r.height].every(Number.isFinite) && r.width > 0 && r.height > 0 ? { x: r.x, y: r.y, width: r.width, height: r.height } : null);
const same = (a, b) => !!a && !!b && a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;
const holds = (r, p) => p.x >= r.x && p.x < r.x + r.width && p.y >= r.y && p.y < r.y + r.height;

const display = (d) => ({ bounds: area(d?.bounds), work: area(d?.workArea) ?? area(d?.bounds) });
/** The display that home, a corner of one, belongs to, or else the one the pointer is on, as {bounds, work}; the given spare area when macOS lists none. */
export function pickDisplay(list, point, spare, home = null) {
  const all = (Array.isArray(list) ? list : []).map(display).filter((d) => d.bounds);
  return [home, point].map((p) => p && all.find((d) => holds(d.bounds, p))).find(Boolean) ?? all[0] ?? { bounds: spare, work: spare };
}
/** How far the menu bar and the Dock reach into the window, so that panels stay clear of them. */
export function insets(work, win) {
  const n = (x) => Math.min(200, Math.max(0, Math.round(x)));
  return { top: n(work.y - win.y), left: n(work.x - win.x), right: n(win.x + win.width - work.x - work.width), bottom: n(win.y + win.height - work.y - work.height) };
}
/** The middle of a screen for the setup window, always smaller than the screen. */
export function middle(work) {
  const width = Math.min(SETUP.width, work.width - 40), height = Math.min(SETUP.height, work.height - 40);
  return { x: Math.round(work.x + (work.width - width) / 2), y: Math.round(work.y + (work.height - height) / 2), width, height };
}
/** The left edge of a screen, from the menu bar down to the Dock. */
export const column = (work) => ({ x: work.x, y: work.y, width: Math.min(COLUMN, work.width), height: work.height });
const PLACE = { small: (d) => middle(d.work), screen: (d) => d.bounds, column: (d) => column(d.work) };

const within = (promise, ms) => new Promise((ok, no) => {
  const t = setTimeout(() => no(new Error('The window did not answer.')), ms);
  Promise.resolve(promise).then((v) => { clearTimeout(t); ok(v); }, (e) => { clearTimeout(t); no(e); });
});

/**
 * @param win     desktop.window     @param screens  desktop.screen
 * @param spare   () => area of the screen as the page knows it
 * @param hasFocus () => boolean     @param onFit    (insets, bounds, shape) => void   where the window is now. Only the whole screen has insets
 * @param onFault (error) => void    something failed; clicks already pass through
 * @param onLost  () => void         the window holds the screen without having the keyboard
 */
export function createHold({ win, screens, spare, hasFocus, onFit = () => {}, onFault, onLost, patience = 1500, beat = 300 }) {
  let turn = 0, want = { shown: true, shape: 'small', grab: false }, at = null, shape = 'small', home = null, stay = false, shown = false, watching = null, without = 0; // home: the display it is on. stay: this change keeps it there, wherever the pointer is
  let under = 0, mixed = false, rounds = 0, answered = 0, up = false; // up: the last that macOS said about it was that it shows

  /**
   * Every change to the window goes through here. macOS may answer late and out of order, and nothing can be asked back except the size.
   * So when two changes were under way together, or one was given up on, the window is set once more after the last answer, one change after another,
   * with more patience each time.
   * The extra that hear() asks for is the only call with options. Given up on, it stops counting, so one that is never answered cannot keep a repair waiting;
   * answered after all, it sets the window once more like any other. It never counts as the answer that letGo() looks for.
   */
  async function call(name, ...args) {
    let over = false; const extra = !!args[1], p = (async () => win[name](...args))();
    if (name === 'getBounds') return within(p, patience);
    if (under++) mixed = true;
    if (name === 'hide') up = false;
    p.then(() => { if (name === 'show' || name === 'hide') up = name === 'show'; }, () => {});
    const end = () => { if (over) mixed = true; else { over = true; under--; } if (mixed) again(0); };
    p.then(end, end);
    try { await within(p, patience * (1 + rounds)); if (name === 'setIgnoreMouseEvents' && !extra) answered++; }
    catch (e) { if (!over) { if (extra) end(); else mixed = true; } throw e; }
  }
  function again(ms) {
    setTimeout(() => { if (under || !mixed || rounds > 7) return; mixed = false; rounds++; at = null; shown = false; place(want); }, ms);
  }

  /** Lets clicks through. Tries harder each time: pass clicks, hide, shrink to nothing. True when passing clicks worked. */
  async function letGo() {
    const before = answered;
    for (const [name, arg] of [['setIgnoreMouseEvents', true], ['hide'], ['setBounds', { x: 0, y: 0, width: 1, height: 1 }]]) {
      try { await call(name, arg); if (name === 'hide') shown = false; if (name === 'setBounds') at = null; return name === 'setIgnoreMouseEvents'; }
      catch (e) { console.warn(`window ${name}:`, e?.message); }
      if (answered !== before) return false; // the window answered a later call: that one decides now
    }
    return false;
  }

  /** Lets the page hear the pointer move while clicks still pass through, so that a card can fill under it. Without it cards only do not react: never a fault. */
  async function hear() {
    try { await call('setIgnoreMouseEvents', true, { forward: true }); } catch (e) { console.warn('window forward:', e?.message); }
  }

  function watch() {
    without = 0;
    watching ??= setInterval(() => {
      without = hasFocus() ? 0 : without + 1;
      if (without * beat >= 1200) { without = 0; onLost(); }
    }, beat);
  }
  function unwatch() { clearInterval(watching); watching = null; }

  async function look() {
    const [point, list] = await Promise.all([within(screens.getCursorScreenPoint(), patience).catch(() => null), within(screens.getAllDisplays(), patience).catch(() => [])]);
    return pickDisplay(list, point, spare(), stay ? home?.bounds : null);
  }
  /** Only ever called while clicks pass through, or for the small setup window. */
  async function fit(to, late) {
    const on = await look(), next = PLACE[to](on);
    if (!same(at, next)) { if (stay || shape === 'column') at = null; await call('setBounds', next); at = next; } // null, on the way to or from the edge: until macOS answers it may have either size, and the way back must not trust the old one
    shape = to; home = on;
    const real = area(await call('getBounds').catch(() => null)) ?? next;
    if (!late()) onFit(to === 'screen' ? insets(on.work, real) : { top: 0, left: 0, right: 0, bottom: 0 }, real, to);
  }

  /** Brings the window to what the state needs. The latest call wins. */
  function apply(next) { rounds = 0; stay = want.shown && (next.shape === 'column' || want.shape === 'column' && !next.grab); return place(next); }
  async function place(next) {
    const mine = ++turn, late = () => mine !== turn;
    want = next;
    if (next.grab && next.shape === 'screen') watch(); else unwatch();
    const passing = letGo(); // before everything else, also on the way to grabbing: the size only changes while clicks pass through
    try {
      if (!(await passing)) {
        if (late()) return;
        if (next.grab) throw new Error('The window could not be prepared.');
        mixed = true; again(patience); return; // hidden, or not even that: try once more in a moment
      }
      if (late()) return;
      if (!next.shown) { shown = false; await call('hide'); return; }
      const there = shown ||= stay && up; // between the strip and the cards a window that is up is not shown again, also in a repair: the app below keeps the keyboard
      if (next.grab && there && next.shape !== 'column') await call('show'); // at once: macOS hands over the keyboard only right after the key press
      if (late()) return;
      if (next.grab || !there || !at || shape !== next.shape) await fit(next.shape, late);
      if (late()) return;
      if (!there) { shown = true; await call('show').catch((e) => { shown = false; throw e; }); }
      if (late()) return;
      if (!next.grab) { hear(); return; } // last, and nobody waits for it: the window already is all that a glance needs
      await call('setIgnoreMouseEvents', false);
      if (late() && !want.grab) await letGo();
    } catch (e) {
      if (late()) return;
      unwatch(); await letGo(); onFault(e);
    }
  }

  return {
    apply, letGo,
    /** The page is about to go. The next one starts from nothing, and until it is ready no screen sized window may stand in the way. */
    leave() { turn++; unwatch(); want = { shown: false, shape, grab: false }; if (shape !== 'small') for (const p of [win.setIgnoreMouseEvents(true), win.hide()]) p.catch(() => {}); },
    /** Now and then: the display this window sits on may have been unplugged or resized, or the Dock may have grown under the strip. Or the way back to the strip failed, and it is tried again. */
    async check() {
      const idle = () => want.shown && !want.grab, whole = () => at && shown && shape === want.shape;
      if (!idle() || !whole() && under) return;
      const list = await screens.getAllDisplays().catch(() => null);
      if (!idle() || whole() && (!Array.isArray(list) || !list.length || list.map(display).some((d) => d.bounds && same(PLACE[want.shape](d), at) && same(d.work, home.work)))) return;
      at = null; stay = true; await place(want);
    },
  };
}
