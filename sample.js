// A pretend Mac for the page outside the installed app. It answers the same programs with believable text, so the preview runs the real readers. Nothing leaves it.
import { newPage, pathFor, toFile } from './pages.js';
import { SUPPORT } from './kit.js';
import { dayOf } from './readings.js';
import { newId, parseSettings } from './data.js';

const day = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return dayOf(d); };
const ago = (min) => new Date(Date.now() - min * 60_000).toISOString();
const wave = (s, lo, hi) => lo + (hi - lo) * (0.5 + 0.3 * Math.sin(Date.now() / 1000 / s) + 0.2 * Math.sin(Date.now() / 1000 / s * 2.7));

function sampleFiles() {
  const list = (id, title, columns) => newPage({ id, kind: 'list', title, columns }), row = (id, parent, title, cells) => newPage({ id, parent, title, cells });
  const pages = [
    list('exam01', 'Изпити и задачи', [{ id: 'st', name: 'Статус', type: 'select', options: ['Предстои', 'Уча', 'Готово'] }, { id: 'dt', name: 'Дата', type: 'date' }]),
    row('exam02', 'exam01', 'Домашно по физика', { st: 'Уча', dt: day(-1) }), row('exam03', 'exam01', 'Есе за Вазов', { st: 'Уча', dt: day(0) }), row('exam04', 'exam01', 'Тест по химия', { st: 'Готово', dt: day(-2) }),
    list('film01', 'Shot list', [{ id: 'ok', name: 'Shot', type: 'check' }, { id: 'dt', name: 'Day', type: 'date' }]),
    row('film02', 'film01', 'Record the room tone', { dt: day(0) }), row('film03', 'film01', 'Bridge at sunset', { ok: true, dt: day(0) }),
  ];
  const card = (at) => JSON.stringify({ app: 'belay', title: '2 agents working, 1 waiting', lines: ['parser: running the tests', 'site: asks to install a package'], tone: 'needs-you', at });
  return new Map([...pages.map((p) => [pathFor(p), toFile(p)]), [`${SUPPORT}/cards/belay.json`, card(ago(2))], ['~/.ssh/config', 'Host lab\nHost nas\n'], ...Object.keys(PROJECTS).map((name) => [`~/Projects/${name}/.git/config`, '[core]\n\tbare = false\n'])]);
}
/** Name to [files that are not committed, commits that are not pushed]. */
const PROJECTS = { Overhang: [3, 2], 'exam-notes': [0, 0], 'Кратък филм': [1, 0], portfolio: [0, 4] };
/** Percent of one core. */
const PROCESSES = [[812, '/Applications/DaVinci Resolve.app/Contents/MacOS/Resolve', () => wave(9, 30, 340)], [813, '/Applications/DaVinci Resolve.app/Contents/Libraries/Fusion/fuscript', () => 12.5], [440, '/Applications/Safari.app/Contents/MacOS/Safari', () => 8.1], [166, '/System/Library/PrivateFrameworks/SkyLight.framework/Resources/WindowServer', () => 6.4]];
const SONG = { app: 'Music', title: 'Светлина над билото', artist: 'The Paper Climbers', length: 225, started: Date.now() - 80_000 };

let down = 8.2e9, up = 9.1e8, last = Date.now();
const ANSWERS = {
  top: () => { const busy = wave(9, 6, 48); return `CPU usage: ${busy.toFixed(1)}% user, 0.0% sys, ${(100 - busy).toFixed(1)}% idle\n\nPID    %CPU\n${PROCESSES.map(([pid, , cpu]) => `${pid}  ${cpu().toFixed(1)}`).join('\n')}\n`; },
  ps: () => PROCESSES.map(([pid, path]) => `  ${pid} ${path}`).join('\n'),
  sysctl: () => '8\n',
  osascript: (args) => { const { started, ...song } = SONG, now = Date.now(); return args.some((a) => a.includes('MRNowPlayingRequest')) ? JSON.stringify({ ...song, seconds: (now - started) / 1000 % song.length, rate: 1, playing: true, at: now }) : ''; },
  git: (args) => { const [changes, ahead] = PROJECTS[args[args.indexOf('-C') + 1].split('/').pop()]; return `# branch.oid 0a1b2c\n# branch.head main\n# branch.upstream origin/main\n# branch.ab +${ahead} -0\n${Array.from({ length: changes }, (_, i) => `? file-${i}\n`).join('')}`; },
  memory_pressure: () => `System-wide memory free percentage: ${Math.round(wave(40, 52, 61))}%`,
  pmset: () => " -InternalBattery-0 (id=1)\t78%; discharging; 6:40 remaining present: true",
  df: () => '/dev/disk3s1s1 482797652 10485760 221000000 5% 404167 2210000000 0% /',
  netstat: () => { const s = (Date.now() - last) / 1000; last = Date.now(); down += s * wave(5, 2e4, 2.6e6); up += s * wave(7, 4e3, 1.6e5); return `en0 1500 <Link#11> a4:83:e7:00:00:01 9 0 ${Math.round(down)} 4 0 ${Math.round(up)} 0`; },
  ssh: () => ` 14:05:01 up 23 days,  4:12,  1 user,  load average: ${wave(20, 0.1, 0.9).toFixed(2)}, 0.30, 0.21\n@@\n4\n@@\nMem: 3936 1200 300 20 2436 2436\n@@\n/dev/sda1 80000000 32000000 48000000 40% /\n@@\nweb|Up 3 days\ndb|Up 3 days\n`,
  curl: (args) => {
    const url = args.at(-1);
    if (url.includes('geocoding')) return JSON.stringify({ results: [{ name: 'Sofia', admin1: 'Sofia-Capital', country: 'Bulgaria', latitude: 42.7, longitude: 23.32 }, { name: 'Sofia', admin1: 'Drochia', country: 'Moldova', latitude: 48, longitude: 27.9 }] });
    if (url.includes('open-meteo')) return JSON.stringify({ current: { temperature_2m: -1, weather_code: 71, wind_speed_10m: 9 }, daily: { temperature_2m_max: [3, 5], temperature_2m_min: [-4, -2], precipitation_probability_max: [70, 20], weather_code: [71, 3] } });
    return { out: `200 0.${Math.round(wave(6, 110, 240))}`, err: `*  expire date: ${new Date(Date.now() + 61 * 864e5).toUTCString().replace(/^\w+, (\d+) (\w+) (\d+) (.*)$/, '$2 $1 $4 $3')}` };
  },
};
const APPS = ['Safari', 'Calendar', 'DaVinci Resolve', 'Ledge', 'Scraps', 'Open Mic', 'Music', 'Notes', 'Visual Studio Code', 'Terminal'];

export function pretendDesk(install) {
  const files = sampleFiles(), key = (p) => p.replace(/^\/preview(?=\/)/, '~'), none = (p) => { throw new Error(`ENOENT: ${p}`); };
  const spawn = (cmd, args = []) => {
    const h = { out: [], err: [], close: [] }, a = ANSWERS[cmd.split('/').pop()]?.(args) ?? '', { out = a, err = '' } = typeof a === 'object' ? a : {};
    let over = false; const end = (code) => { if (!over) { over = true; h.close.forEach((f) => f(code)); } };
    setTimeout(() => { h.out.forEach((f) => f(out)); h.err.forEach((f) => f(err)); end(0); }, a ? 250 : 700);
    return { stdout: { on: (_, f) => h.out.push(f) }, stderr: { on: (_, f) => h.err.push(f) }, stdin: { write: async () => {}, end: async () => {} }, on: (e, f) => h[e]?.push(f), kill: async () => end(null) };
  };
  const fs = {
    readFile: async (p) => files.get(key(p)) ?? none(p), writeFile: async (p, t) => { files.set(key(p), t); }, rename: async (a, b) => { files.set(key(b), files.get(key(a))); files.delete(key(a)); }, mkdir: async () => {},
    stat: async (p) => (files.has(key(p)) ? { mtimeMs: 1, birthtimeMs: 1, isFile: true, isDirectory: false } : { isFile: false, isDirectory: true }), realpath: async (p) => p,
    readdir: async (p) => (p === '/Applications' ? APPS.map((n) => ({ name: `${n}.app`, isDirectory: true })) : [...new Map([...files.keys()].filter((f) => f.startsWith(`${key(p)}/`)).map((f) => f.slice(key(p).length + 1).split('/')).map(([name, ...more]) => [name, { name, isFile: !more.length, isDirectory: !!more.length }])).values()]),
  };
  return { kind: 'web', install, mac: true, home: '/preview', d: { fs, childProcess: { spawn } } };
}
export const sampleSettings = () => parseSettings({ city: { name: 'Sofia, Bulgaria', lat: 42.7, lon: 23.32 }, servers: [{ id: 's1', kind: 'ssh', host: 'lab' }, { id: 's2', kind: 'web', url: 'https://example.org' }], folders: ['~/Projects'], panelKeys: { weather: 'Alt+Shift+W', servers: 'Alt+Shift+S' } });
export const sampleTimers = () => [{ id: newId(), name: 'Физика', minutes: 50, end: Date.now() + 31 * 60_000 + 12_000, rung: false }];
