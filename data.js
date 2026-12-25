// The shapes of everything Overhang keeps, and the one place where a file becomes one of them. No DOM.

/**
 * @typedef {'tl'|'tc'|'tr'|'ml'|'mc'|'mr'|'bl'|'bc'|'br'} Slot          top, middle, bottom by left, centre, right
 * @typedef {{id:string, slot:Slot, on:boolean}} Place                    the order in the array is the order inside a slot
 * @typedef {string} Folder                                             '~', '~/…' or '/…', where Git projects are looked for. Settings also has folders:Folder[]
 * @typedef {{name:string, lat:number, lon:number}} City
 * @typedef {{id:string, kind:'web', url:string}|{id:string, kind:'ssh', host:string}} Server
 * @typedef {{rest:'edge'|'cards'|'hidden', pops:boolean, shortcut:string, sound:boolean, calendar:boolean, city:City|null, servers:Server[], places:Place[], panelKeys:Object<string, string>, recent:string[]}} Settings   panelKeys: panel id to the keys that show or hide it, only for panels that have some.
 *   rest: what stays on the screen when the person lets go, as in layer.js. pops: a card comes out by itself when it needs the person
 * @typedef {{id:string, name:string, minutes:number, end:number, rung:boolean}} Timer     end: ms since 1970, so a reload changes nothing
 * @typedef {{id:string, name:string, phrases:string[], steps:Step[]}} Routine
 * @typedef {{id:string, type:string, must:boolean} & Object<string, string|number|boolean>} Step   fields by type: see steps.js. must: a failure ends the routine
 * @typedef {Object<string, string>} Approvals                            step id to the exact text that was allowed
 */
import { LONGEST, STEPS } from './steps.js';

export const SLOTS = ['tl', 'tc', 'tr', 'ml', 'mc', 'mr', 'bl', 'bc', 'br'];
export const PLACES = [['now', 'tl'], ['timers', 'tl'], ['playing', 'bl'], ['work', 'bl'], ['weather', 'bl'], ['mac', 'tr'], ['servers', 'tr'], ['cards', 'br']].map(([id, slot]) => ({ id, slot, on: true }));
export const MOST_SERVERS = 20;
export const MOST_FOLDERS = 10;
export const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => (b % 36).toString(36)).join('');

const list = (x) => (Array.isArray(x) ? x : []);
const obj = (x) => (x && typeof x === 'object' && !Array.isArray(x) ? x : {});
const text = (x, max = 200) => (typeof x === 'string' ? x.slice(0, max) : '');
const idOf = (x) => (/^[\w-]{1,40}$/.test(x?.id) ? x.id : newId());

/** An ssh host name from ~/.ssh/config. Nothing a command line could take for an option. */
export const goodHost = (s) => typeof s === 'string' && /^[A-Za-z0-9_][A-Za-z0-9._-]{0,252}$/.test(s);
/** An address curl may ask, normalised, or null. A bare name gets https, one on this machine or network http. */
export function goodUrl(s) {
  const t = String(s ?? '').trim();
  let u; try { u = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(t) ? t : `${/^(localhost|127\.|192\.168\.|10\.|[\w-]+\.local\b)/i.test(t) ? 'http' : 'https'}://${t}`); } catch { return null; }
  return /^https?:$/.test(u.protocol) && u.hostname && !u.username && !u.password && !/\s/.test(t) ? u.href : null;
}
export function parseServer(x) {
  const s = obj(x), url = s.kind === 'web' && goodUrl(s.url);
  if (url) return { id: idOf(s), kind: 'web', url };
  return s.kind === 'ssh' && goodHost(s.host) ? { id: idOf(s), kind: 'ssh', host: s.host } : null;
}
/** A folder as it is kept, or null. home: with it, a folder inside the home folder starts with '~', so that it is there only once. */
export function parseFolder(x, home = '') {
  const t = typeof x === 'string' && x.length <= 1000 ? x.trim() : ''; if (!/^(~(\/|$)|\/)/.test(t) || /\p{Cc}/u.test(t)) return null;
  const parts = t.split('/').filter((p) => p && p !== '.'); if (!parts.length || parts.includes('..')) return null;
  const path = parts[0] === '~' && t[0] === '~' ? parts.join('/') : `/${parts.join('/')}`;
  return home && `${path}/`.startsWith(`${home}/`) ? `~${path.slice(home.length)}` : path;
}
export const sameFolder = (a, b) => a.toLowerCase() === b.toLowerCase(); // as a Mac's disk sees it
export function parseCity(x) {
  const c = obj(x);
  return text(c.name) && typeof c.lat === 'number' && typeof c.lon === 'number' && Math.abs(c.lat) <= 90 && Math.abs(c.lon) <= 180 ? { name: text(c.name), lat: c.lat, lon: c.lon } : null;
}
function parsePlaces(x) {
  const known = new Map(PLACES.map((p) => [p.id, p])), out = [];
  for (const p of list(x)) if (known.has(p?.id)) { out.push({ id: p.id, slot: SLOTS.includes(p.slot) ? p.slot : known.get(p.id).slot, on: p.on !== false }); known.delete(p.id); }
  return [...out, ...known.values()];
}
const ACCEL = /^((Command|Control|Alt|Shift)\+){2,3}([A-Z0-9]|F\d{1,2}|Space|Up|Down|Left|Right)$/;
/** No two panels share keys, and none has the main shortcut's. */
function parsePanelKeys(x, main) {
  const all = obj(x), used = [main], out = {};
  for (const { id } of PLACES) { const k = text(all[id]); if (ACCEL.test(k) && !used.includes(k)) { used.push(k); out[id] = k; } }
  return out;
}

/** @returns {Settings} */
export function parseSettings(x) {
  const s = obj(x), shortcut = ACCEL.test(s.shortcut) ? s.shortcut : 'Alt+Shift+H';
  return {
    rest: ['cards', 'hidden'].includes(s.rest) ? s.rest : 'edge', pops: s.pops !== false, shortcut, panelKeys: parsePanelKeys(s.panelKeys, shortcut), // rest: 'glance', from before, is the edge now
    sound: s.sound !== false, calendar: s.calendar === true, city: parseCity(s.city),
    servers: list(s.servers).map(parseServer).filter(Boolean).slice(0, MOST_SERVERS), places: parsePlaces(s.places),
    folders: list(s.folders).map((f) => parseFolder(f)).filter((f, i, all) => f && all.findIndex((g) => g && sameFolder(f, g)) === i).slice(0, MOST_FOLDERS),
    recent: list(s.recent).filter((r) => typeof r === 'string').slice(0, 30),
  };
}
/** @returns {Timer[]} */
export const parseTimers = (x) => list(x).filter((t) => t && Number.isFinite(t.end) && Number.isFinite(t.minutes)).map((t) => ({ id: idOf(t), name: text(t.name, Infinity), minutes: t.minutes, end: t.end, rung: t.rung === true }));
/** @returns {Approvals} */
export const parseApprovals = (x) => Object.fromEntries(Object.entries(obj(x)).filter(([, v]) => typeof v === 'string'));

/** A step with exactly the fields of its type, or null for a type this version does not know. */
export function parseStep(x) {
  const s = obj(x), type = Object.hasOwn(STEPS, s.type) ? STEPS[s.type] : null;
  if (!type) return null;
  const out = { id: idOf(s), type: s.type, must: s.must === true };
  for (const [k, f] of Object.entries(type.fields)) out[k] = typeof s[k] === typeof f.start && (typeof s[k] !== 'number' || Number.isFinite(s[k])) && (!f.options || Object.hasOwn(f.options, s[k])) ? s[k] : f.start;
  return out;
}
export function parseRoutine(x) {
  const r = obj(x);
  return { id: idOf(r), name: text(r.name, Infinity) || 'Routine', phrases: list(r.phrases).map((p) => text(p, Infinity).trim()).filter(Boolean), steps: list(r.steps).map(parseStep).filter(Boolean) }; // nothing is cut: what is too long is told
}

const step = (type, fields) => ({ id: newId(), type, must: false, ...fields });
/** The three routines a new installation starts with. They are ordinary routines: change or delete them. */
export const readyMade = () => [
  { id: newId(), name: 'Study', phrases: ['учене', 'да уча'], steps: [
    step('link', { url: 'https://claude.ai/artifact/CEt1Dat3zPUquixzYvNkGG' }), step('hideOthers', {}), step('timer', { minutes: 50, name: 'Study' })] },
  { id: newId(), name: 'Film', phrases: ['филм', 'монтаж'], steps: [
    step('openApp', { app: 'DaVinci Resolve', ifThere: true }), step('file', { path: '~/Ledge/' })] },
  { id: newId(), name: 'Wind Down', phrases: ['край на деня', 'лека нощ'], steps: [
    step('appearance', { mode: 'dark' }), step('volume', { level: 20 }), step('note', { title: 'What went well today', text: '' })] },
].map(parseRoutine);
/** Without a file there are the ready-made ones; an empty list stays empty. */
export const parseRoutines = (x) => (x === undefined ? readyMade() : list(x).map(parseRoutine));

/** Text to hand to someone else. Approvals never leave this Mac. */
export const exportRoutine = ({ name, phrases, steps }) => JSON.stringify({ overhang: 1, routines: [{ name, phrases, steps: steps.map(({ id, ...s }) => s) }] }, null, 2);
/** Routines from such text, or an Error with what to do. Every id is new, so nothing that was allowed before is allowed now. */
export function importRoutines(s) {
  let x; try { x = JSON.parse(s); } catch { throw new Error('This is not a routine file. Copy the whole text, from the first { to the last }.'); }
  const raw = Array.isArray(x) ? x : list(x?.routines), out = raw.filter((r) => Array.isArray(r?.steps)).map((r) => ({ r: { ...parseRoutine({ ...r, id: null }) }, lost: r.steps.length }));
  if (!out.length) throw new Error('There is no routine in this text.');
  for (const { r } of out) {
    if (r.steps.length > 200) throw new Error(`${r.name.slice(0, 40)} has too many steps. 200 is the most.`);
    if ([r.name, ...r.phrases].some((t) => t.length > 200)) throw new Error('A name in this text is too long. 200 characters is the most.');
    const i = r.steps.findIndex((s) => Object.values(s).some((v) => typeof v === 'string' && v.length > LONGEST));
    if (i >= 0) throw new Error(`Step ${i + 1} of ${r.name}, ${STEPS[r.steps[i].type].name}, is too long, so nothing was added. ${LONGEST} characters is the most.`);
  }
  return out.map(({ r, lost }) => ({ routine: { ...r, steps: r.steps.map((s) => ({ ...s, id: newId() })) }, left: lost - r.steps.length }));
}

/** Moves a panel to a slot, before another panel or at the end. */
export function placeIn(places, id, slot, before = null) {
  const me = places.find((p) => p.id === id); if (!me || !SLOTS.includes(slot) || before === id) return places;
  const rest = places.filter((p) => p.id !== id), i = before ? rest.findIndex((p) => p.id === before) : -1;
  return i < 0 ? [...rest, { ...me, slot }] : [...rest.slice(0, i), { ...me, slot }, ...rest.slice(i)];
}
/** One press of an arrow key: up and down go through the panels of the slot first, then on to the next slot. */
export function nudge(places, id, dir) {
  const me = places.find((p) => p.id === id), n = SLOTS.indexOf(me?.slot); if (n < 0) return places;
  const row = Math.floor(n / 3), col = n % 3, inSlot = (s) => places.filter((p) => p.slot === s && p.on), mates = inSlot(me.slot), i = mates.indexOf(me);
  if (dir === 'left' || dir === 'right') { const c = col + (dir === 'left' ? -1 : 1); return c < 0 || c > 2 ? places : placeIn(places, id, SLOTS[row * 3 + c]); }
  if (dir === 'up') return i > 0 ? placeIn(places, id, me.slot, mates[i - 1].id) : row > 0 ? placeIn(places, id, SLOTS[n - 3]) : places;
  if (i < mates.length - 1) return placeIn(places, id, me.slot, mates[i + 2]?.id ?? null);
  return row < 2 ? placeIn(places, id, SLOTS[n + 3], inSlot(SLOTS[n + 3])[0]?.id ?? null) : places;
}
