// Whether the pointer has come to the edge or left the cards. A window that lets clicks through hears nothing it can rely on, so the pointer is asked for instead, a few times a second.

const NEAR = 180, FAR = 400;

/** Says near once the pointer has been on a zone for 180 ms, and far once it has been off for 400 ms, by turns. Pure, by the clock it is given. */
export function createEdge({ onNear, onFar }) {
  let was = null, since = 0, said = null; // was: on a zone at the last look. said: what was told last, true for near
  return {
    sample(inside, now) {
      if (inside !== was) { was = inside; since = now; }
      if (inside === said || now - since < (inside ? NEAR : FAR)) return;
      said = inside; (inside ? onNear : onFar)();
    },
    /** The zones are different now: count from the beginning. */
    reset() { was = said = null; },
  };
}

const PATIENCE = 1000;

/**
 * Asks where the pointer is and tells the edge, one question at a time.
 * No answer counts as being off: what is out goes back in, and never stands in the way because macOS would not say where the pointer is.
 * @param where  () => Promise<{x, y}|null>   in the coordinates of the page
 * @param inside ({x, y}) => boolean          the zones of this moment
 * @param held   () => boolean                the person is busy with what is out, wherever the pointer is
 */
export function follow({ edge, where, inside, held = () => false, every = 150, now = Date.now }) {
  let timer = null, asking = false, lay, moved = false; // lay: where the pointer was when the zones changed, null for nowhere. What comes up under a pointer that nobody moves was not pointed at.
  async function look() {
    if (asking) return; asking = true;
    let t; const p = await Promise.race([Promise.resolve().then(where).catch(() => null), new Promise((ok) => { t = setTimeout(ok, PATIENCE, null); })]);
    clearTimeout(t); asking = false; if (timer === null) return;
    if (lay === undefined) lay = p; else if (p) moved ||= p.x !== lay?.x || p.y !== lay?.y;
    edge.sample(held() || !!p && moved && inside(p), now());
  }
  return {
    on(yes) { if (yes) timer ??= setInterval(look, every); else { clearInterval(timer); timer = null; } },
    /** The zones changed. pointed: the pointer brought that about itself, so where it is counts at once. */
    fresh(pointed = false) { edge.reset(); lay = undefined; moved = pointed; },
  };
}
