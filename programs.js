// Running programs with an end: tied to a signal, with a limit, a few at a time. No DOM.

/** Programs that were told to end and have not, by desk. The same one is not started a third time beside them: a disk that hangs would use up every place. */
const stuck = new WeakMap();
const MOST_STUCK = 2;

/**
 * The desk with every program it starts tied to a signal: when the signal fires, they are asked to end, and after the grace made to.
 */
export function stoppable(desk, signal, grace = 2000) {
  const spawn = (...a) => {
    signal.throwIfAborted();
    const start = desk.d.childProcess, key = JSON.stringify(a.slice(0, 2)), left = stuck.get(start) ?? new Map(), count = (n) => left.set(key, (left.get(key) ?? 0) + n); stuck.set(start, left);
    if ((left.get(key) ?? 0) >= MOST_STUCK) throw new Error('It still hangs from the last time.');
    const p = start.spawn(...a); let hard = null, told = false;
    const stop = () => { told = true; count(1); p.kill().catch(() => {}); hard = setTimeout(() => { p.kill('SIGKILL').catch(() => {}); }, grace); };
    signal.addEventListener('abort', stop, { once: true });
    p.on('close', () => { clearTimeout(hard); if (told) count(-1); signal.removeEventListener('abort', stop); });
    return p;
  };
  return { ...desk, d: { childProcess: { spawn }, fs: desk.d.fs } };
}

/** Resolves work(desk), or rejects after ms or when the signal fires, whether its programs end or not. */
export async function limited(desk, ms, signal, work) {
  const mine = new AbortController(); let t, stop;
  const late = new Promise((_, no) => { stop = () => { no(new Error('No answer in time')); mine.abort(); }; t = setTimeout(stop, ms); if (signal.aborted) stop(); else signal.addEventListener('abort', stop, { once: true }); });
  late.catch(() => {});
  try { if (signal.aborted) return await late; return await Promise.race([work(stoppable(desk, mine.signal)), late]); }
  finally { clearTimeout(t); signal.removeEventListener('abort', stop); }
}

/** Promise.all over a list with at most n under way. A slow one holds up one place, not everybody. */
export async function pooled(list, n, f) {
  const out = new Array(list.length); let next = 0;
  await Promise.all(Array.from({ length: Math.min(n, list.length) }, async () => { while (next < list.length) { const i = next++; out[i] = await f(list[i]); } }));
  return out;
}
