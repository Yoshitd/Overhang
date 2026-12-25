// The panels. One registry: what each is called, how often it looks, how it reads, and how it is drawn from what it read.
import { el, jxa, run, when } from './kit.js';
import { fromFile, ROOT, FOLDERS } from './pages.js';
import { readCards } from './cards.js';
import { JXA } from './mac.js';
import { isOld, OLD } from './pops.js';
import { limited, pooled } from './programs.js';
import { MOST_PROJECTS, readWork } from './work.js';
import { button, iconButton, langOf, svg } from './ui.js';
import * as r from './readings.js';

const MIN = 60_000;
/** For every curl: brackets in an address are only brackets, never a list of addresses. */
const CURL = ['--globoff', '-sS'];
/** What a program prints, or '' when it fails or takes too long: one that hangs costs one line of a panel, not the panel. */
const text = (desk, signal, cmd, args) => limited(desk, 8000, signal, (d) => run(d, cmd, args)).then((x) => x.out, () => '');
const row = (label, value, ...more) => el('div.line', {}, el('span', {}, label), el('span.val', {}, value ?? 'no reading'), ...more);
const meter = (percent, bad) => el('div.meter', { 'aria-hidden': 'true', 'data-bad': percent >= bad }, el('i', { style: `width:${Math.min(100, percent)}%` }));
const shortUrl = (u) => u.replace(/^https?:\/\//, '').replace(/\/$/, '');
/** On a node that says how far something has played: board.js counts on from here every second. */
const counting = (d) => ({ 'data-since': d.at - d.seconds * 1000 / d.rate, 'data-length': d.length, 'data-rate': d.rate === 1 ? null : d.rate });
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** Only the fields at the top are needed, and the text below can be very long. */
const headOf = (s) => { const i = /^---\r?\n/.test(s) ? s.indexOf('\n---', 3) : -1; return i < 0 ? '' : s.slice(0, i + 5); };

/** Ledge's pages, read again only where a file changed. */
function ledge() {
  const kept = new Map(), dir = `${ROOT}/${FOLDERS.page}`;
  return async (desk) => {
    let names; try { names = await desk.d.fs.readdir(dir); } catch (e) { if (e.message.startsWith('ENOENT')) return []; throw e; }
    const paths = names.filter((n) => n.isFile && n.name.endsWith('.md') && !n.name.startsWith('.')).map((n) => `${dir}/${n.name}`);
    for (const p of kept.keys()) if (!paths.includes(p)) kept.delete(p);
    await pooled(paths, 20, async (p) => {
      try {
        const stat = await desk.d.fs.stat(p); if (kept.get(p)?.mtimeMs === stat.mtimeMs) return;
        const { id, kind, title, parent, columns, cells, trashed } = fromFile(headOf(await desk.d.fs.readFile(p, 'utf8')), p, stat);
        kept.set(p, { mtimeMs: stat.mtimeMs, page: { id, kind, title, parent, columns, cells, trashed } });
      } catch (e) { if (!e.message.startsWith('ENOENT')) console.warn('Ledge:', p, e.message); } // moved while we looked
    });
    return [...kept.values()].map((k) => k.page);
  };
}

function spark(past) {
  const w = 60, pts = past.map((v, i) => `${(w - past.length + i + 1) / w * 100},${(24 - v * 0.22).toFixed(1)}`).join(' ');
  return svg('svg', { class: 'spark', viewBox: '0 0 100 26', preserveAspectRatio: 'none', 'aria-hidden': 'true' }, svg('path', { d: 'M0 25H100' }), svg('polyline', { points: pts }));
}

/** @type {Object<string, {title:string, source?:{every:number, limit?:number, read:Function}, view:(app:object, reading:object)=>{nodes:Node[], quiet?:boolean, tone?:string}, brief?:(app:object, reading:object)=>Brief|null}>}
 * @typedef {{text:string, say:string, tone?:'needs-you'|'problem', attrs?:object}} Brief   its line on the edge strip. text: at most 6 characters. say: the whole of it, for a screen reader and the tooltip. attrs: for the text, so that what tick() refreshes in a card runs there too
 */
export const PANELS = {
  now: {
    title: 'Now',
    source: { every: MIN, read: ((pages) => async ({ desk }) => r.due(await pages(desk), r.dayOf(new Date())))(ledge()) },
    view(app, { data }) {
      const items = data ?? [], events = app.settings.calendar ? app.reading('events') : { data: null, error: '' }, now = new Date();
      const late = (d) => { const n = Math.round((new Date(`${r.dayOf(now)}T12:00`) - new Date(`${d}T12:00`)) / 864e5); return n === 1 ? 'yesterday' : `${n} days late`; };
      return { nodes: [
        el('p.clock', { 'data-clock': '' }, app.time()), el('p.date', { 'data-date': '' }, app.date()),
        events.data?.length ? el('ul.next', { 'aria-label': 'Calendar' }, events.data.slice(0, 5).map((e) => el('li', {}, el('span', { lang: langOf(e.title) }, e.title), el('span.val', {}, e.allDay ? 'all day' : when(new Date(e.start).toISOString()))))) : null,
        events.error ? el('p.trouble', {}, `Calendar: ${events.error}`) : null,
        items.length ? el('ul.next', { 'aria-label': 'Due in Ledge' }, items.slice(0, 5).map((i) => el('li', { 'data-late': i.late }, el('span', { lang: langOf(i.title) }, i.title), el('span.val', {}, i.late ? late(i.date) : 'today'))))
          : data && el('p.none', {}, 'Nothing is due today.'),
        items.length > 5 ? el('p.none', {}, `And ${items.length - 5} more in Ledge.`) : null,
      ].filter(Boolean) };
    },
    brief: (app, { data }) => ({ text: app.time(), say: `${app.date()}${data ? `, ${data.length || 'nothing'} due in Ledge` : ''}`, attrs: { 'data-clock': '' } }),
  },
  events: { // shown inside Now; Calendar is slow, so it is asked seldom
    source: { every: 10 * MIN, limit: MIN, read: async ({ desk }) => r.parseEvents(await jxa(desk, JXA.events).catch((e) => { throw e.kind === 'automation' ? new Error('not allowed. Turn it on in System Settings, Privacy & Security, Automation.') : e; }), Date.now()) },
  },
  playing: {
    title: 'Playing',
    source: { every: 5000, limit: 15_000, async read({ desk }, before) {
      const text = await jxa(desk, JXA.playing).catch((e) => { throw e.kind === 'failed' ? new Error('macOS does not say what is playing.') : e; }), now = Date.now(), d = r.parsePlaying(text, now);
      return d && { ...d, paused: r.pausedAt(d, before, now) };
    } },
    view(app, { data: d }) {
      if (!d) return { quiet: true, nodes: [el('p.none', {}, 'Nothing is playing.')] };
      const now = Date.now(), at = r.position(d, now), time = at !== null && [el('span', d.playing ? counting(d) : {}, r.clock(at)), d.length && ` of ${r.clock(d.length)}`], where = d.playing ? d.app || 'Played' : d.app ? `Paused in ${d.app}` : 'Paused';
      return { quiet: !d.playing && now - d.paused > OLD, nodes: [
        el('p.song', {}, el('strong', { lang: langOf(d.title), title: d.title }, d.title), d.artist && el('span', { lang: langOf(d.artist) }, d.artist)),
        time ? row(where, time, d.length && meter(at / d.length * 100, 101)) : el('p.none', {}, where),
      ] };
    },
    brief: (app, { data: d }) => (d?.playing && d.seconds !== null ? { text: r.clock(r.position(d, Date.now()), true), say: `Playing ${[d.title, d.artist].filter(Boolean).join(', ')}`, attrs: { ...counting(d), 'data-short': '' } } : null),
  },
  work: {
    title: 'Unfinished Work',
    source: { every: 2 * MIN, limit: 45_000, read: ({ desk, settings, signal }) => readWork(desk, settings.folders, signal) },
    view(app, { data: d }) {
      if (!app.settings.folders.length) return { quiet: true, nodes: [button('Choose A Project Folder', () => app.send({ type: 'open', sheet: 'settings' }))] };
      if (!d) return { nodes: [el('p.none', {}, 'Looking through your projects')] };
      const none = d.looked ? 'Everything is committed.' : d.skipped || d.silent || d.unread.length ? '' : 'There is no Git project in these folders.', left = d.open.length - 5;
      return { nodes: [
        d.open.length ? el('ul.work', {}, d.open.slice(0, 5).map((p) => el('li', {}, el('span', { lang: langOf(p.name) }, p.name), el('span.val', {}, [p.changes && plural(p.changes, 'change'), p.ahead && `${p.ahead} to push`].filter(Boolean).join(', '))))) : none && el('p.none', {}, none),
        ...[left > 0 && `And ${left} more.`, d.skipped && `${plural(d.skipped, 'project')} not looked at: the Git settings there can start programs.`, d.silent && `Git gave no answer for ${plural(d.silent, 'project')}.`, d.more && `Only the first ${MOST_PROJECTS} projects are looked at.`].filter(Boolean).map((t) => el('p.none', {}, t)),
        ...d.unread.map((f) => el('p.trouble', {}, `${f} cannot be read.`)),
      ].filter(Boolean) };
    },
    brief: (app, { data: d }) => (d?.open.length ? { text: String(d.open.length), say: `Unfinished work in ${plural(d.open.length, 'project')}` } : null),
  },
  timers: {
    title: 'Timers',
    view(app) {
      const list = [...app.timers.all].sort((a, b) => a.end - b.end);
      return { quiet: !list.length, tone: list.some((t) => t.rung) ? 'needs-you' : '', nodes: list.length ? [el('ul.timers', {}, list.map((t) => el('li', { 'data-rung': t.rung },
        el('span.t-name', { lang: langOf(t.name) }, t.name || `${t.minutes} min`), t.rung ? el('span.t-left', {}, 'Done') : el('span.t-left', { 'data-until': t.end }, r.countdown(t.end - Date.now())),
        el('span.ct-note', {}, `${t.rung ? 'at' : 'until'} ${when(new Date(t.end).toISOString())}`), iconButton('close', t.rung ? `Remove ${t.name || 'timer'}` : `Cancel ${t.name || 'timer'}`, () => app.cancelTimer(t.id), { 'data-key': t.id }))))] : [el('p.none', {}, 'No timer runs. Type this:', el('kbd', {}, 'timer 25 physics'))] };
    },
    /** One that rang comes first, then the next to end. Under an hour it runs by itself. */
    brief(app) {
      const [t] = [...app.timers.all].sort((a, b) => b.rung - a.rung || a.end - b.end); if (!t) return null;
      const name = t.name || 'Timer', left = t.end - Date.now(), min = Math.ceil(left / MIN), at = when(new Date(t.end).toISOString());
      if (t.rung) return { text: 'Done', say: `${name}, done at ${at}`, tone: 'needs-you' };
      return { say: `${name}, until ${at}`, ...(min > 60 ? { text: `${Math.floor(min / 60)}h ${String(min % 60).padStart(2, '0')}` } : { text: r.countdown(left), attrs: { 'data-until': t.end } }) };
    },
  },
  mac: {
    title: 'This Mac',
    source: { every: 5000, limit: 15_000, async read({ desk, signal }, before) {
      const [top, ps, cores, pressure, batt, df, net] = await Promise.all([text(desk, signal, 'top', ['-l', '2', '-s', '1', '-n', '20', '-o', 'cpu', '-stats', 'pid,cpu']), text(desk, signal, 'ps', ['-Awwo', 'pid=,comm=']), before?.cores ?? text(desk, signal, 'sysctl', ['-n', 'hw.logicalcpu']).then((n) => +n || null), text(desk, signal, 'memory_pressure', ['-Q']), text(desk, signal, 'pmset', ['-g', 'batt']), text(desk, signal, 'df', ['-k', '/']), text(desk, signal, 'netstat', ['-ibn'])]);
      const cpu = r.parseCpu(top), memory = r.parsePressure(pressure) ?? r.parseVmStat(await text(desk, signal, 'vm_stat', [])), disk = r.parseDisk(df), total = r.parseNet(net), sent = total && { ...total, at: Date.now() };
      if (cpu === null && memory === null && !disk) throw new Error('macOS gave no readings.');
      return { cpu, cores, busiest: r.parseBusiest(top, ps, cores), memory, disk, battery: r.parseBattery(batt), net: r.rate(before?.sent, sent), sent, past: [...(before?.past ?? []), cpu ?? 0].slice(-60) };
    } },
    view(app, { data: d }) {
      if (!d) return { nodes: [el('p.none', {}, 'Reading')] };
      const b = d.battery, left = b?.minutes ? `, ${r.duration(b.minutes)} ${b.at === 'charging' ? 'to full' : 'left'}` : b && { full: ', full', plugged: ', plugged in', charging: ', charging' }[b.at] || '';
      return { nodes: [
        row('Processor', d.cpu === null ? null : `${d.cpu}%`), spark(d.past),
        row('Busiest', d.busiest ? [el('span.cut', { title: d.busiest.name }, `${d.busiest.name},`), ` ${d.busiest.percent}%`] : 'none'),
        row('Memory', d.memory === null ? null : `${d.memory}%`, d.memory !== null && meter(d.memory, 90)),
        b && row('Battery', `${b.percent}%${left}`, meter(b.percent, 101)),
        row('Free disk', d.disk && r.bytes(d.disk.free)),
        row('Download', d.net ? `${r.bytes(d.net.down)}/s` : 'measuring'), row('Upload', d.net ? `${r.bytes(d.net.up)}/s` : 'measuring'),
      ].filter(Boolean) };
    },
    brief: (app, { data }) => (Number.isFinite(data?.cpu) ? { text: `${data.cpu}%`, say: `Processor ${data.cpu}%` } : null),
  },
  servers: {
    title: 'Servers',
    source: { every: MIN, limit: 45_000, read: ({ desk: whole, settings, signal }) => pooled(settings.servers, 7, (s) => limited(whole, 13_000, signal, async (desk) => {
      if (s.kind === 'web') return { id: s.id, kind: 'web', name: shortUrl(s.url), ...r.parseCurl(await run(desk, 'curl', ['--globoff', '-sv', '-L', '--max-redirs', '5', '--proto', '=http,https', '--proto-redir', '=http,https', '-o', '/dev/null', '-m', '12', '-w', '%{http_code} %{time_total}', '--url', s.url]), Date.now()) };
      const got = await run(desk, 'ssh', ['-T', '-o', 'BatchMode=yes', '-o', 'ConnectTimeout=5', '-o', 'ClearAllForwardings=yes', '--', s.host, r.LOOK]), look = r.parseLook(got.out);
      return { id: s.id, kind: 'ssh', name: s.host, look, ok: !!look, trouble: look ? '' : got.code === 0 ? 'It answered, but not in a way Overhang can read.' : r.sshTrouble(got) };
    }).catch((e) => ({ id: s.id, kind: s.kind, name: s.host ?? shortUrl(s.url), look: null, ok: false, trouble: e.message }))) },
    view(app, { data }) {
      if (!app.settings.servers.length) return { quiet: true, nodes: [el('p.none', {}, 'No server is watched yet.'), button('Add A Server', () => app.send({ type: 'open', sheet: 'settings' }))] };
      const bad = (data ?? []).filter((s) => !s.ok), toneOf = (s) => (!s.ok ? 'bad' : (s.days ?? 99) < 15 || s.look?.disk > 90 || s.look?.memory > 92 || s.look?.containers?.ill.length ? 'warn' : 'good'), worst = ['bad', 'warn', 'good'], item = (s) => {
        const l = s.look, tone = toneOf(s);
        const facts = s.trouble || (l ? [l.up && `up ${l.up}`, l.load !== null && `load ${l.load}${l.cores ? ` of ${l.cores}` : ''}`, l.memory !== null && `memory ${l.memory}%`, l.disk !== null && `disk ${l.disk}%`, l.containers && (l.containers.ill.length ? `unwell: ${l.containers.ill.join(', ')}` : plural(l.containers.running, 'container'))]
          : [String(s.status), `${s.ms} ms`, s.days !== null && (s.days < 0 ? 'certificate ran out' : `certificate ${plural(s.days, 'day')}`)]).filter(Boolean).join(', ');
        return el('li', { 'data-tone': tone }, el('strong', {}, s.name), el('span.val', {}, tone === 'bad' && !s.trouble ? `down, ${facts}` : facts));
      };
      return { tone: bad.length ? 'problem' : '', nodes: data ? [el('ul.hosts', {}, [...data].sort((a, b) => worst.indexOf(toneOf(a)) - worst.indexOf(toneOf(b))).map(item))] : [el('p.none', {}, 'Asking the servers')] };
    },
    brief(app, { data }) {
      if (!data?.length) return null;
      const bad = data.filter((s) => !s.ok); if (!bad.length) return { text: `${data.length} up`, say: `${plural(data.length, 'server')} up` };
      return { text: bad.length > 9 ? `${bad.length} off` : `${bad.length} down`, say: `Down: ${bad.map((s) => s.name).join(', ')}`, tone: 'problem' };
    },
  },
  cards: {
    title: 'Agents',
    source: { every: 5000, read: ({ desk }) => readCards(desk) },
    view(app, { data }) {
      const list = data ?? [], wants = list.some((c) => c.tone === 'needs-you' && !isOld(c));
      return { quiet: !list.length, tone: wants ? 'needs-you' : list.some((c) => c.tone === 'problem' && !isOld(c)) ? 'problem' : '', nodes: list.length ? list.slice(0, 4).map((c) => el('article.card', { 'data-tone': c.tone, 'data-old': isOld(c) },
        el('h3', { lang: langOf(c.title) }, c.title), c.tone === 'needs-you' && !isOld(c) && el('span.flag', {}, 'Needs you'), c.lines.length ? el('ul', {}, c.lines.map((l) => el('li', { lang: langOf(l) }, l))) : null,
        el('p.ct-note', {}, `${c.app[0].toUpperCase()}${c.app.slice(1)}, ${isOld(c) ? `old, from ${when(c.at)}` : when(c.at)}`))) : [el('p.none', {}, 'Belay shows its agents here while they work.')] };
    },
    brief(app, { data }) {
      const list = (data ?? []).filter((c) => !isOld(c)), c = ['needs-you', 'problem'].map((t) => list.find((x) => x.tone === t)).find(Boolean) ?? list[0]; if (!c) return null;
      return { say: c.title, ...({ 'needs-you': { text: 'Asks', tone: 'needs-you' }, problem: { text: 'Error', tone: 'problem' } }[c.tone] ?? { text: 'OK' }) };
    },
  },
  weather: {
    title: 'Weather',
    source: { every: 30 * MIN, async read({ desk, settings }) {
      const { lat, lon } = settings.city;
      const got = await run(desk, 'curl', [...CURL, '--fail', '-m', '15', '--url', `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,weather_code,wind_speed_10m&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max,weather_code&timezone=auto&forecast_days=2`]);
      if (got.code !== 0) throw new Error('No answer from the weather service.');
      return r.parseWeather(got.out);
    } },
    view(app, { data: w }) {
      const city = app.settings.city; if (!city) return { quiet: true, nodes: [el('p.none', {}, 'Name your city to see its weather here.'), button('Choose A City', () => app.send({ type: 'open', sheet: 'settings' }))] };
      if (!w) return { nodes: [el('p.none', {}, 'Asking for the weather')] };
      const day = (name, d) => d && row(name, `${d.lo}° to ${d.hi}°${d.rain === null ? '' : `, rain ${d.rain}%`}`);
      return { nodes: [el('p.sky', {}, el('span', {}, `${w.now}°`), el('span', {}, el('strong', {}, w.sky), el('span.ct-note', { lang: langOf(city.name) }, city.name.split(',')[0]))), day('Today', w.today), day('Tomorrow', w.tomorrow)].filter(Boolean) };
    },
    brief: (app, { data: w }) => (app.settings.city && w ? { text: `${w.now}°`, say: `${app.settings.city.name.split(',')[0]}, ${w.now}°, ${w.sky.toLowerCase()}` } : null),
  },
};
/** The sources that have to be looked at now. */
export const wanted = (settings) => settings.places.filter((p) => p.on).flatMap((p) => (p.id === 'now' && settings.calendar ? ['now', 'events'] : p.id === 'weather' && !settings.city ? [] : p.id === 'servers' && !settings.servers.length ? [] : p.id === 'work' && !settings.folders.length ? [] : PANELS[p.id].source ? [p.id] : []));
/** Cities by name, to choose from. */
export async function findCity(desk, name) {
  const got = await run(desk, 'curl', [...CURL, '--fail', '-m', '15', '--url', `https://geocoding-api.open-meteo.com/v1/search?count=5&format=json&language=${/[а-я]/i.test(name) ? 'bg' : 'en'}&name=${encodeURIComponent(name)}`]);
  if (got.code !== 0) throw new Error('No answer from the weather service. Check the connection and try again.');
  return r.parseGeo(got.out);
}
