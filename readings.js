// What the Mac, a server, Calendar, Ledge and the weather service print, turned into plain values. No DOM, no Mac.
// Every reader returns null, or leaves a part null, when the text is not what it expects: a panel then shows a dash and not a wrong number.
import { goodHost } from './data.js';

/** "12.5", "12,5" */
const num = (s) => { const n = Number.parseFloat(String(s ?? '').replace(',', '.')); return Number.isFinite(n) ? n : null; };
const words = (line) => line.trim().split(/\s+/);

/** CPU in use, in percent, from `top`. The last sample counts: the first one is the average since the Mac started. */
export function parseCpu(out) {
  const idle = num([...out.matchAll(/CPU usage:.*?([\d.,]+)%\s*idle/g)].at(-1)?.[1]);
  return idle === null ? null : Math.min(100, Math.max(0, Math.round(100 - idle)));
}
/** What a program is called by a person: the outermost app it is part of, or else its file. Web pages in Safari and Mail run as programs of their own, which do not say whose they are. */
const called = (path) => (/^com\.apple\.WebKit\b/.test(path.split('/').pop()) ? 'Web pages' : /(?:^|\/)([^/]+)\.app\//i.exec(path)?.[1] ?? path.split('/').pop().replace(/^-/, '')); // "-zsh": a login shell
/**
 * What keeps the Mac busiest: {name, percent}, of the whole Mac, or null under 2%. From the last sample of `top -stats pid,cpu`, with the names of `ps -Awwo pid=,comm=`.
 * An app counts with all its helpers. top counts 100 for each core, and itself, which only runs because we ask.
 */
export function parseBusiest(top, ps, cores) {
  const paths = new Map([...ps.matchAll(/^\s*(\d+)\s+(\S.*?)\s*$/gm)].map((m) => [m[1], m[2]])), all = new Map(), from = top.lastIndexOf('%CPU');
  if (!paths.size || from < 0 || !cores) return null;
  for (const [, pid, cpu] of top.slice(from).matchAll(/^\s*(\d+)\s+([\d.,]+)\s*$/gm)) {
    const name = pid === '0' ? 'macOS' : called(paths.get(pid) ?? ''), key = name.toLowerCase(), one = all.get(key) ?? { name, cpu: 0 };
    if (!name || key === 'top') continue; // one that started after ps looked has no name
    one.cpu += num(cpu); if (name < one.name) one.name = name; all.set(key, one); // of "claude" and "Claude" the capital one is the app
  }
  const most = [...all.values()].sort((a, b) => b.cpu - a.cpu)[0], percent = most ? most.cpu / cores : 0;
  return percent >= 2 ? { name: most.name, percent: Math.min(100, Math.round(percent)) } : null;
}
/** Memory in use, in percent, from `memory_pressure -Q`. */
export function parsePressure(out) {
  const free = num(/free percentage:\s*([\d.,]+)%/.exec(out)?.[1]);
  return free === null ? null : Math.round(100 - free);
}
/** The same from `vm_stat`, counted as Activity Monitor does: apps, wired and compressed. */
export function parseVmStat(out) {
  const page = (name) => num(new RegExp(`^"?${name}"?:\\s*(\\d+)`, 'mi').exec(out)?.[1]) ?? 0;
  const wired = page('Pages wired down'), packed = page('Pages occupied by compressor');
  const all = page('Pages free') + page('Pages active') + page('Pages inactive') + page('Pages speculative') + wired + packed;
  const apps = Math.max(0, (page('Anonymous pages') || page('Pages active')) - page('Pages purgeable'));
  return all ? Math.round((apps + wired + packed) / all * 100) : null;
}
/** {percent, at:'battery'|'charging'|'full'|'plugged', minutes:number|null}, or null for a Mac without a battery. From `pmset -g batt`. */
export function parseBattery(out) {
  const m = /(\d+)%;\s*([^;\n]+)(?:;\s*([^\n]*))?/.exec(out); if (!m) return null;
  const t = /(\d+):(\d\d) remaining/.exec(m[3] ?? ''), minutes = t ? +t[1] * 60 + +t[2] : null;
  const at = /^discharging/.test(m[2]) ? 'battery' : /^charging|finishing/.test(m[2]) ? 'charging' : /^charged/.test(m[2]) ? 'full' : 'plugged';
  return { percent: +m[1], at, minutes: minutes && (at === 'battery' || at === 'charging') ? minutes : null };
}
/** {total, free} in bytes, from `df -k`. */
export function parseDisk(out) {
  const m = /\s(\d+)\s+(\d+)\s+(\d+)\s+\d+%/.exec(out.split('\n').find((l) => /\d+%.*\s\/\s*$/.test(l)) ?? '');
  return m && +m[1] ? { total: +m[1] * 1024, free: +m[3] * 1024 } : null;
}
/** {down, up}: bytes so far over Wi-Fi and cable, from `netstat -ibn`. Tunnels are left out: their traffic is already counted. */
export function parseNet(out) {
  let down = 0, up = 0, seen = false;
  for (const line of out.split('\n')) {
    if (!/^en\d+\*?\s+\d+\s+<Link#/.test(line)) continue;
    const c = words(line).slice(-7).map(num); if (c.length < 7 || c.includes(null)) continue; // Ipkts Ierrs Ibytes Opkts Oerrs Obytes Coll
    down += c[2]; up += c[5]; seen = true;
  }
  return seen ? { down, up } : null;
}
/** Bytes per second between two looks, or null when there is nothing to compare with. */
export function rate(before, after) {
  const s = before && after ? (after.at - before.at) / 1000 : 0;
  return s > 0.5 && after.down >= before.down && after.up >= before.up ? { down: (after.down - before.down) / s, up: (after.up - before.up) / s } : null;
}

// ---------- what is playing

/**
 * @typedef {{app:string, title:string, artist:string, seconds:number|null, length:number|null, rate:number, playing:boolean, at:number}} Playing
 * at: the moment when it was at `seconds`. rate: 1.5 for one and a half times as fast. length: null for a live stream, and where a browser does not say.
 */
/** @returns {Playing|null} from JXA.playing; null when nothing plays. */
export function parsePlaying(text, now) {
  let x; try { x = JSON.parse(text); } catch { return null; }
  const word = (v) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, 300) : ''), sane = (v) => (Number.isFinite(v) && v >= 0 && v < 360_000 ? v : null), title = word(x?.title), app = word(x?.app);
  if (!title && !app) return null;
  const length = sane(x.length) || null, seconds = sane(x.seconds), playing = x.playing === true && x.rate !== 0; // some live streams give an absurd number instead of none
  return { app, title: title || 'Untitled', artist: word(x.artist), seconds: length && seconds !== null ? Math.min(seconds, length) : seconds, length, rate: playing && x.rate > 0 ? x.rate : 1, playing, at: Number.isFinite(x.at) && x.at <= now ? x.at : now };
}
/** Where it is now, in seconds, or null when nobody says. */
export const position = (x, now) => (x.seconds === null ? null : Math.min(x.seconds + (x.playing ? (now - x.at) / 1000 * x.rate : 0), x.length ?? Infinity));
/** Since when it is paused, or null while it plays. before: the Playing we read last, with its own `paused`. Some players give no new time when they pause: then it is when we first saw it. */
export const pausedAt = (x, before, now) => (x.playing ? null : before && !before.playing && before.title === x.title ? before.paused : before?.playing && x.at <= before.at ? now : x.at);

// ---------- projects

/** Whether the Git settings of a project can make Git start a program when it only looks at the files, or hide such settings in another file. Git LFS is well known and may stay, because the look goes without it. */
export const startsPrograms = (config) => /\[\s*(filter|include)|worktreeconfig/i.test(config.replaceAll('[filter "lfs"]', ''));
/** {changes, ahead}: files that are not committed, and commits that are not pushed, from `git status --porcelain=v2 --branch`. A branch that was never pushed anywhere has nothing to compare with: 0. */
export function parseStatus(out) {
  if (!/^# branch\.oid /m.test(out)) return null;
  return { changes: out.match(/^[12u?] /gm)?.length ?? 0, ahead: +(/^# branch\.ab \+(\d+) -\d+$/m.exec(out)?.[1] ?? 0) };
}

// ---------- servers

export function sshHosts(config) {
  const names = config.split(/\r?\n/).flatMap((l) => /^\s*Host(?:\s+|\s*=\s*)([^#]+)/i.exec(l)?.[1].trim().split(/\s+/) ?? []);
  return [...new Set(names.map((n) => n.replace(/^"|"$/g, '')).filter(goodHost))]; // "*", "!x" and "?" are patterns, not hosts
}

/** The only thing ever run on a server. It reads and changes nothing. */
export const LOOK = "uptime; echo @@; nproc 2>/dev/null || sysctl -n hw.ncpu; echo @@; free -m 2>/dev/null || vm_stat; echo @@; df -Pk /; echo @@; docker ps --format '{{.Names}}|{{.Status}}' 2>/dev/null";

/** {up, load, cores, memory, disk, containers:null|{running, ill:string[]}} */
export function parseLook(out) {
  const [time = '', cores = '', mem = '', disk = '', docker = ''] = out.slice(Math.max(0, out.search(/^.*\bup\b.*load average/m))).split(/^@@$/m);
  if (!/load average/.test(time)) return null;
  const up = /\bup\s+(\d+\s+(?:days?|hrs?|mins?|secs?)|\d+:\d\d)/.exec(time)?.[1] ?? null, hm = /^(\d+):(\d\d)$/.exec(up ?? '');
  const m = /^Mem:\s+(.*)$/m.exec(mem), c = m && words(m[1]).map(num), d = parseDisk(disk);
  const rows = docker.split('\n').map((l) => l.trim().split('|')).filter((r) => r.length === 2 && r[0]);
  return {
    up: hm ? `${+hm[1]} h ${+hm[2]} min` : up?.replace(/\s+/g, ' ') ?? null,
    load: num(/load averages?:\s*([\d.,]+)/.exec(time)?.[1].replace(/,$/, '')), cores: num(cores),
    memory: c ? (c[0] ? Math.round((c[0] - (c[5] ?? c[2])) / c[0] * 100) : null) : parseVmStat(mem),
    disk: d && Math.round((d.total - d.free) / d.total * 100),
    containers: rows.length ? { running: rows.length, ill: rows.filter((r) => /unhealthy|restarting|paused/i.test(r[1])).map((r) => r[0]) } : null,
  };
}
const CURL = { 6: 'The name was not found', 7: 'It refuses connections', 28: 'No answer in time', 35: 'The secure connection failed', 47: 'It redirects in a circle', 52: 'It sent nothing back', 56: 'The connection broke off', 60: 'The certificate is not valid' };
/** {ok, status, ms, days, trouble}: days left on the certificate, from `curl -sv -w '%{http_code} %{time_total}'`. */
export function parseCurl({ code, out, err }, now) {
  const [status, time] = words(out).slice(-2), until = Date.parse(/expire date:\s*(.+)/.exec(err)?.[1] ?? '');
  const days = Number.isNaN(until) ? null : Math.floor((until - now) / 864e5);
  if (code !== 0) return { ok: false, status: null, ms: null, days, trouble: CURL[code] ?? `curl ended with code ${code ?? 'none'}` };
  return { ok: +status >= 200 && +status < 400, status: +status, ms: Math.round((num(time) ?? 0) * 1000), days, trouble: '' };
}
export function sshTrouble({ code, err }) {
  if (/permission denied/i.test(err)) return 'It wants a password. Set up a key for it first.';
  if (/host key verification failed/i.test(err)) return 'Not known yet. Connect to it once in Terminal.';
  if (/could not resolve/i.test(err)) return 'The name was not found';
  if (/timed out/i.test(err)) return 'No answer in time';
  if (/refused/i.test(err)) return 'It refuses connections';
  return code === null ? 'No answer in time' : err.trim().split('\n').at(-1).slice(0, 120) || `ssh ended with code ${code}`;
}

// ---------- weather

const SKY = [[[0], 'Clear'], [[1, 2], 'Some clouds'], [[3], 'Cloudy'], [[45, 48], 'Fog'], [[51, 53, 55, 56, 57], 'Drizzle'], [[61, 63, 80, 81], 'Rain'], [[65, 82], 'Heavy rain'], [[66, 67], 'Freezing rain'], [[71, 73, 77, 85], 'Snow'], [[75, 86], 'Heavy snow'], [[95, 96, 99], 'Thunderstorm']];
export const sky = (code) => SKY.find(([codes]) => codes.includes(code))?.[1] ?? 'Unknown';
export function parseWeather(text) {
  const x = JSON.parse(text), c = x.current, d = x.daily;
  if (!Number.isFinite(c?.temperature_2m)) throw new Error('The weather service sent something unexpected.');
  const day = (i) => (Number.isFinite(d?.temperature_2m_max?.[i]) ? { hi: Math.round(d.temperature_2m_max[i]), lo: Math.round(d.temperature_2m_min[i]), rain: d.precipitation_probability_max?.[i] ?? null, sky: sky(d.weather_code?.[i]) } : null);
  return { now: Math.round(c.temperature_2m), sky: sky(c.weather_code), wind: Math.round(c.wind_speed_10m ?? 0), today: day(0), tomorrow: day(1) };
}
/** Places to choose from: [{name, lat, lon}] */
export const parseGeo = (text) => (JSON.parse(text).results ?? []).filter((r) => Number.isFinite(r.latitude) && Number.isFinite(r.longitude)).map((r) => ({ name: [r.name, r.admin1 !== r.name && r.admin1, r.country].filter(Boolean).join(', '), lat: r.latitude, lon: r.longitude }));

// ---------- what is next

export const dayOf = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const DONE = new Set('done finished complete completed closed shipped read watched submitted cancelled canceled dropped archived skipped готово готов готова готови завършено завършен завършена завършени приключено приключен свършено направено предадено предаден взет взето взета прочетено гледано минало минал отказано отменено'.split(' '));
const isDone = (v) => typeof v === 'string' && DONE.has(v.normalize('NFC').trim().toLowerCase());

/**
 * Rows of Ledge lists that are due: [{id, title, list, date, late}], oldest first. today: 'YYYY-MM-DD'.
 * A past date counts as late only in a list that can say "done" (a checkbox or a status), otherwise a diary would be late forever.
 */
export function due(pages, today) {
  const lists = new Map(pages.filter((p) => p.kind === 'list' && !p.trashed).map((p) => [p.id, p])), out = [];
  for (const row of pages) {
    const l = !row.trashed && lists.get(row.parent); if (!l) continue;
    const cols = l.columns.filter((c) => c && typeof c.id === 'string'), of = (type) => cols.filter((c) => c.type === type);
    if (of('check').some((c) => row.cells[c.id] === true) || of('select').some((c) => isDone(row.cells[c.id]))) continue;
    const dates = of('date').map((c) => /^\d{4}-\d\d-\d\d/.exec(row.cells[c.id])?.[0]).filter(Boolean).sort(), canEnd = of('check').length + of('select').length > 0;
    const date = dates.find((d) => d === today || (d < today && canEnd));
    if (date) out.push({ id: row.id, title: row.title || 'Untitled', list: l.title, date, late: date < today });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title, ['bg', 'en']));
}
/** Events from Calendar that are not over yet, in order. */
export function parseEvents(text, now) {
  return JSON.parse(text).filter((e) => Number.isFinite(e.start) && e.end > now).map((e) => ({ title: String(e.title || 'Untitled'), start: e.start, end: e.end, allDay: e.allDay === true })).sort((a, b) => b.allDay - a.allDay || a.start - b.start);
}

// ---------- how values are written

export function bytes(n) {
  const units = ['B', 'KB', 'MB', 'GB', 'TB']; let i = 0;
  while (n >= 999.5 && i < 4) { n /= 1000; i++; }
  return `${i < 2 || n >= 99.5 ? Math.round(n) : n.toFixed(1)} ${units[i]}`;
}
export const duration = (min) => (min < 60 ? `${min} min` : `${Math.floor(min / 60)} h${min % 60 ? ` ${min % 60} min` : ''}`);
/** 754000 ms to '12:34', 3725000 to '1:02:05'. Rounds up, so a timer never shows 0:00 before it rings. */
export function countdown(ms) {
  const s = Math.max(0, Math.ceil(ms / 1000)), h = Math.floor(s / 3600), pad = (n) => String(n).padStart(2, '0');
  return h ? `${h}:${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}` : `${Math.floor(s / 60)}:${pad(s % 60)}`;
}
/** Seconds that have played, to '1:20' or '1:02:05'. short: at most six characters, '1h 02'. */
export const clock = (s, short) => (short && s >= 3600 ? `${Math.floor(s / 3600)}h ${String(Math.floor(s / 60) % 60).padStart(2, '0')}` : countdown(Math.floor(s) * 1000));
/** What a clock that counts up by itself says now, from the data of its node. since: when second 0 was, in ms. length: where it stops, in seconds. rate: how fast it runs. short: see above. */
export const played = ({ since, length = Infinity, rate = 1, short }, now) => clock(Math.max(0, Math.min((now - since) / 1000 * rate, length)), short !== undefined);
