// Several named timers. Each is stored by the moment it ends, so neither a reload nor sleep changes it.
import { run } from './kit.js';
import { newId } from './data.js';

const SHOWN_AFTER = 10 * 60_000;
export const running = (timers) => timers.filter((t) => !t.rung).sort((a, b) => a.end - b.end);

/** @param onRing (timer, late) => void. late: it ended more than two minutes ago, while the app was closed or the Mac asleep. */
export function createTimers({ onChange, onRing, now = Date.now }) {
  let all = [];
  const put = (next) => { all = next; onChange(all); };
  return {
    get all() { return all; },
    load(list) { all = list.filter((t) => !t.rung); onChange(all); },
    add(minutes, name) { const t = { id: newId(), name, minutes, end: now() + minutes * 60_000, rung: false }; put([...all, t]); return t; },
    remove(id) { put(all.filter((t) => t.id !== id)); },
    tick() {
      const over = all.filter((t) => !t.rung && t.end <= now()), old = all.filter((t) => t.rung && now() - t.end > SHOWN_AFTER && !over.includes(t));
      if (!over.length && !old.length) return;
      put(all.filter((t) => !old.includes(t)).map((t) => (over.includes(t) ? { ...t, rung: true } : t)));
      for (const t of over) onRing(t, now() - t.end > 120_000);
    },
  };
}

/**
 * A page that cannot be seen gets its clock slowed to once a minute. A small sleeping program wakes it for the next timer instead.
 * Returns set(end or null).
 */
export function alarm(desk, onWake) {
  let at = null, p = null;
  const drop = () => { p?.kill().catch(() => {}); p = null; };
  return (end) => {
    if (end === at) return;
    at = end; drop(); if (end === null) return;
    const mine = { ...desk, d: { childProcess: { spawn: (...a) => (p = desk.d.childProcess.spawn(...a)) } } };
    run(mine, 'sleep', [String(Math.max(0.1, (end - Date.now()) / 1000 + 0.05).toFixed(2))]).then((r) => { if (r.code === 0 && at === end) onWake(); }, (e) => console.warn('alarm:', e.message));
  };
}

let audio;
/** Three struck notes made here. Resolves false when the page is not allowed to make a sound yet. */
export async function chime() {
  audio ??= new AudioContext();
  if (audio.state !== 'running') await Promise.race([audio.resume(), new Promise((r) => setTimeout(r, 300))]);
  if (audio.state !== 'running') return false;
  [[659, 0], [784, 0.22], [988, 0.44], [988, 1.1]].forEach(([hz, at]) => {
    const t = audio.currentTime + at, o = audio.createOscillator(), g = audio.createGain();
    o.type = 'triangle'; o.frequency.value = hz; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.35, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.9);
    o.connect(g).connect(audio.destination); o.start(t); o.stop(t + 1);
  });
  return true;
}
