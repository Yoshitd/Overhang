// Looks things up on a rhythm, only for panels that can be seen, and never twice at once for one panel.

/** @typedef {{data:any, error:string, at:number|null}} Reading   error: why the last look failed; data is then still the one before it */

const NOTHING = { data: null, error: '', at: null };

/** After a failure: less and less often. What is asked often waits up to eight times as long; what is asked seldom is tried soon and then ever later, up to its usual rhythm. */
const pause = (every, fails) => (every <= 60_000 ? every * 2 ** Math.min(fails, 3) : Math.min(every, 60_000 * 2 ** (fails - 1)));

/**
 * @param sources {id: {every:ms, limit?:ms, read:(signal, before) => Promise<any>}}
 * Call tick(visible ids) about once a second.
 */
export function createPoller(sources, onChange, now = Date.now) {
  const all = Object.fromEntries(Object.entries(sources).map(([id, s]) => [id, { s, busy: false, again: false, due: 0, fails: 0, reading: NOTHING }]));
  async function look(id, e) {
    e.busy = true; e.again = false;
    const limit = e.s.limit ?? 20_000, stop = new AbortController(), t = setTimeout(() => stop.abort(new Error('It took too long.')), limit);
    let t2; const givenUp = new Promise((_, no) => { t2 = setTimeout(no, limit * 1.2, new Error('It took too long.')); }); // it had time to end; whatever still comes is ignored
    try {
      const data = await Promise.race([e.s.read(stop.signal, e.reading.data), givenUp]); e.fails = 0; e.reading = { data, error: '', at: now() };
    }
    catch (err) { e.fails++; e.reading = { ...e.reading, error: stop.signal.aborted ? 'It took too long.' : err?.message || 'It did not work.' }; }
    clearTimeout(t); clearTimeout(t2); e.busy = false;
    e.due = e.again ? 0 : now() + (e.fails ? pause(e.s.every, e.fails) : e.s.every);
    onChange(id, e.reading);
  }
  return {
    reading: (id) => all[id]?.reading ?? NOTHING,
    tick(visible) { for (const id of visible) { const e = all[id]; if (e && !e.busy && now() >= e.due) look(id, e); } },
    /** The connection is back: what failed is tried now. */
    hurry() { for (const e of Object.values(all)) if (e.fails) { e.fails = 1; e.due = 0; } },
    /** Something it depends on changed: look again at the next tick. clear drops what is shown now. */
    refresh(id, clear = false) { const e = all[id]; e.due = 0; e.again = e.busy; e.fails = 0; if (clear) e.reading = NOTHING; },
  };
}
