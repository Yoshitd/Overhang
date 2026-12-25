// Runs one routine at a time, step after step. A failed step does not stop the rest unless it says so.
import { asks, Skip, STEPS, problem } from './steps.js';

/**
 * @typedef {{state:'waiting'|'running'|'done'|'failed'|'skipped', why:string}} Knot
 * @typedef {{routine:import('./data.js').Routine, at:'running'|'finished'|'stopped', knots:Knot[]}} Run
 */

/**
 * @param context (signal) => what the steps need, see Ctx in steps.js
 * @param allowed (step, text) => true when the person said yes to exactly this text
 * @param onChange (run) => void, after every change
 */
export function createRunner({ context, allowed, onChange }) {
  let run = null, stopper = null;
  const set = (patch) => { run = { ...run, ...patch }; onChange(run); };
  const knot = (i, state, why = '') => set({ knots: run.knots.map((k, j) => (j === i ? { state, why } : k)) });

  async function one(x, step, signal) {
    const missing = problem(step); if (missing) throw new Error(missing);
    const text = await asks(step, x.desk); x.yes = text;
    if (text !== null && !allowed(step, text)) throw new Skip('You have not allowed this command.');
    const stopped = new Promise((_, no) => signal.addEventListener('abort', () => no(new Skip('Stopped.')), { once: true }));
    await Promise.race([STEPS[step.type].run(x, step), stopped]);
  }
  return {
    get run() { return run; },
    /** Resolves the finished run, or null when another one is still going. */
    async start(routine) {
      if (run?.at === 'running') return null;
      const { signal } = stopper = new AbortController(), x = context(signal);
      run = { routine, at: 'running', knots: routine.steps.map(() => ({ state: 'waiting', why: '' })) }; onChange(run);
      let ended = '';
      for (const [i, step] of routine.steps.entries()) {
        if (ended) { knot(i, 'skipped', ended); continue; }
        knot(i, 'running');
        try { await one(x, step, signal); knot(i, 'done'); }
        catch (e) {
          knot(i, e instanceof Skip ? 'skipped' : 'failed', e?.message || 'It did not work.');
          if (!(e instanceof Skip) && step.must) ended = 'The step before it had to work.';
        }
        if (signal.aborted) ended = 'Stopped.';
      }
      set({ at: signal.aborted ? 'stopped' : 'finished' });
      return run;
    },
    stop() { if (run?.at === 'running') stopper.abort(); },
    clear() { if (run?.at !== 'running') { run = null; onChange(null); } },
  };
}
/** A wait that a signal can end. */
export const sleeper = (signal) => (ms) => new Promise((ok) => { const t = setTimeout(ok, ms); signal.addEventListener('abort', () => { clearTimeout(t); ok(); }, { once: true }); });
