// Holds the one app object and connects the parts: the layer's state, the window, the panels, the command bar, routines, timers, the menu bar.
import { SUPPORT, askAccess, copyText, el, installStrip, jsonFile, jxa, openDesk, run, savedTheme, setIcon, setTheme, setupList, toast } from './kit.js';
import { addPage } from './pages.js';
import { parseApprovals, parseRoutines, parseSettings, parseTimers } from './data.js';
import { createEdge, follow } from './edge.js';
import { createHold } from './hold.js';
import { createKeys } from './keys.js';
import { first, step, windowFor } from './layer.js';
import { commandBar } from './bar.js';
import { board } from './board.js';
import { JXA } from './mac.js';
import { PANELS, wanted } from './panels.js';
import { createPoller } from './poller.js';
import { alerts, createPops } from './pops.js';
import { countdown, duration } from './readings.js';
import { askSheet, rope, routinesSheet } from './routinesview.js';
import { createRunner, sleeper } from './runner.js';
import { pretendDesk, sampleSettings, sampleTimers } from './sample.js';
import { settingsSheet } from './settingsview.js';
import { fromKeys, label } from './shortcut.js';
import { stoppable } from './programs.js';
import { unapproved } from './steps.js';
import { alarm, chime, createTimers, running } from './timers.js';
import { appIcon, iconButton, trayIcon } from './ui.js';

const $ = (id) => document.getElementById(id);
const WINDOW = { frame: false, transparent: true, alwaysOnTop: true, hasShadow: false, resizable: false, dragHeight: 0, width: 1200, height: 800 };
const SHEETS = { settings: settingsSheet, routines: routinesSheet, ask: askSheet };
const NAME = 'Overhang', RECENT = 20;

let hold = null, files = null, sheet = null, wake = null, panicking = false, trayOn = false, trayShown = '', drawDesk = null, given = Promise.resolve(), backs = 0, handing = Promise.resolve();
let origin = { x: 0, y: 0 }, pointer = null; // origin: where the page begins on the screen. pointer: where it is in the preview, which has nobody to ask
const missed = []; // what went wrong while nothing was on the screen and notifications are off

// Armed before anything else exists: whatever breaks from here on, clicks go through to the Mac again.
function panic(e) {
  hold?.letGo();
  console.warn('fault:', e?.stack ?? e);
  if (panicking) return;
  panicking = true;
  try {
    if (app.live && ['active', 'out'].includes(app.layer.at)) { send({ type: 'fault' }); app.trouble(`Something went wrong, so ${NAME} let go of your screen: ${e?.message ?? e}`); }
  } finally { panicking = false; }
}
addEventListener('error', (e) => { if (!/^ResizeObserver loop/.test(e.message)) panic(e.error ?? e.message); });
addEventListener('unhandledrejection', (e) => panic(e.reason));
addEventListener('pagehide', () => hold?.leave());

const app = {
  desk: null, live: false,        // live: the installed window on a Mac, set up. Otherwise the desk is a pretend one
  layer: first(), settings: parseSettings(), routines: [], approvals: {}, apps: [], sample: null, ask: null, lastRoutine: null, recording: null, // recording: what every shortcut does while a new one is being chosen; it is given the keys that were pressed
  timers: createTimers({ onChange: timersChanged, onRing: ring }), poller: null, runner: null,
  keys: createKeys({ // the preview has nothing to ask: there the page listens by itself
    mac: { allowed: async () => !app.live || allowed('shortcuts'), register: async (k, press) => !app.live || app.desk.d.globalShortcut.register(k, press), unregister: async (k) => { if (app.live) await app.desk.d.globalShortcut.unregister(k); } },
    saved: () => ({ main: app.settings.shortcut, ...app.settings.panelKeys }),
    save(who, k) { if (who === 'main') { app.set({ shortcut: k }); drawDesk?.(); } else app.set({ panelKeys: Object.fromEntries(Object.entries({ ...app.settings.panelKeys, [who]: k }).filter(([, x]) => x)) }); },
    name: ownerName, onPress: pressed }),
  send,
  time: () => new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }),
  date: () => new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' }).replace(',', ''),
  reading: (id) => app.poller?.reading(id) ?? { data: null, error: '', at: null },
  world: () => ({ routines: app.routines, apps: app.apps, timers: running(app.timers.all), running: app.runner?.run?.at === 'running' ? app.runner.run.routine.name : '', recent: app.settings.recent }),
  set(patch) { app.settings = { ...app.settings, ...patch }; save('settings', app.settings); if (patch.rest) drawDesk?.(); if (patch.places) { panels.arrange(); sheet?.places?.(); } panels.draw(); },
  setRoutines(next) { app.routines = next; save('routines', next); bar.draw(); drawTray(); },
  theme(name) { setTheme(name); see(); },
  /** A line at the bottom of the screen. It cannot be clicked while clicks pass through, so nothing important hides behind its button. */
  notice: (text, action) => toast(text, action, action ? 8000 : 5000),
  /** Something went wrong. With nothing on the screen macOS says it, or else we do at the next opening. */
  async trouble(text) { if (!app.live || app.layer.at !== 'hidden') app.notice(text); else if (!(await notify(text))) missed.push(text); },
  copy: (text) => (app.live ? copyText(app.desk, text) : navigator.clipboard.writeText(text)),
  reopen: () => drawSheet(app.layer.open, true),
  cancelTimer(id) { const t = app.timers.all.find((x) => x.id === id); app.timers.remove(id); if (t && !t.rung) app.notice(`${t.name || 'Timer'} cancelled.`); },
  ring: () => chime().then((ok) => { if (!ok && app.live) return run(app.desk, 'afplay', ['/System/Library/Sounds/Glass.aiff']); }).catch((e) => console.warn('sound:', e.message)),

  act(m, typed) {
    app.settings = { ...app.settings, recent: [m.id, ...app.settings.recent.filter((r) => r !== m.id)].slice(0, RECENT) }; save('settings', app.settings);
    ACTS[m.act.do](m.act, typed);
  },
  approve(need) { app.approvals = { ...app.approvals, ...Object.fromEntries(need.map(({ step: s, text }) => [s.id, text])) }; save('approvals', app.approvals); },
  /** back: the sheet it was tested from, which then stays open. sure: do not ask; commands without a yes are left out. */
  async startRoutine(routine, back = null, sure = false) {
    if (app.runner.run?.at === 'running') { app.trouble(`${app.runner.run.routine.name} is still running. Stop it first.`); return; }
    if (!routine.steps.length) { app.trouble(`${routine.name} has no steps yet. Add some under Routines.`); return; }
    const need = sure ? [] : await unapproved(routine, app.approvals, app.desk);
    if (need.length) { app.ask = { routine, need, back }; if (app.layer.at === 'active' && app.layer.open === 'ask') drawSheet('ask'); else send({ type: 'show', sheet: 'ask' }); return; }
    if (!back) { if (app.layer.at === 'active') send({ type: 'toggle' }); await given; }
    const done = await app.runner.start(routine); if (!done) return;
    if (!app.live && done.at === 'finished') app.notice('This was a rehearsal. In the app on your Mac the steps really happen.');
    const bad = done.knots.filter((k) => k.state === 'failed');
    if (bad.length && app.layer.at === 'hidden') app.trouble(`${routine.name}: ${bad.length} of ${done.knots.length} steps failed. ${bad[0].why}`);
    setTimeout(() => { if (app.runner.run === done) app.runner.clear(); }, back ? 0 : bad.length ? 60_000 : 8000);
  },
  stopRoutine: () => app.runner.stop(),
  clearRun: () => app.runner.clear(),
};

// ---------- the state, the window, the screen. The window always comes first.
function send(event) {
  const was = app.layer, now = step(was, event); if (now === was) return;
  app.layer = now;
  const placed = hold && was.at !== now.at ? hold.apply(windowFor(now)) : null;
  try { show(event, was, now, placed); } catch (e) { panic(e); } // whoever called may swallow an error, and the screen would stay held
}
function show(event, was, now, placed) {
  if (was.at === 'hidden' && now.at !== 'hidden' && missed.length) app.notice(missed.splice(0).join(' '));
  see(['blur', 'near', 'far'].includes(event.type)); // the line survives a look elsewhere
  if (now.open !== was.open) drawSheet(now.open);
  if (now.at === 'active') { if (!now.open) bar.focus(); else if (was.at !== 'active') focusSheet(); }
  if (was.at === 'active' && now.at !== 'active' && ['toggle', 'escape', 'outside', 'hide'].includes(event.type)) given = giveBack();
  if (was.at === 'out' && now.at !== 'active' && document.hasFocus()) given = giveBack(); // a click on a card brought us forward
  if (event.type === 'peek') given = Promise.resolve(placed).then(giveBack); // a window that comes up after a shortcut takes the keyboard, and a glance may not have it
  if (now.at !== was.at) { follower.on(['edge', 'out'].includes(now.at)); follower.fresh(['near', 'far'].includes(event.type)); drawTray(); tick(); setAlarm(); }
}
function see(keepLine = false) {
  const { at, open } = app.layer, active = at === 'active', body = document.body.dataset;
  body.at = at; body.open = open ?? '';
  $('setup').hidden = at !== 'setup'; $('layer').hidden = at === 'setup' || at === 'hidden'; $('boot').hidden = true;
  layer.inert = !active && at !== 'out'; $('cols').inert = active && !!open; panels.movable(active);
  if (!active) { app.recording?.(); if (keepLine) bar.pause(); else bar.clear(); }
  bar.draw();
  if (at !== 'setup') { panels.draw(); panels.wire(active && !open); }
}
/** The keyboard goes back to the app below, which had it before. */
async function giveBack() {
  if (!app.live) return;
  const mine = ++backs;
  try {
    const id = await jxa(app.desk, JXA.behind, [NAME]);
    if (/^\w[\w.-]*$/.test(id) && app.layer.at !== 'active' && mine === backs) await (handing = run(app.desk, 'open', ['-b', id]));
  } catch (e) { console.warn('keyboard:', e.message); }
}

function drawSheet(name, keep = false) {
  const scroll = keep ? $('sheet').querySelector('.sheet-body')?.scrollTop ?? 0 : 0;
  sheet?.close?.(); sheet = name ? SHEETS[name](app) : null; $('sheet').hidden = !sheet; if (!sheet) { $('sheet').replaceChildren(); return; }
  $('sheet').dataset.wide = !!sheet.wide; $('sheet').setAttribute('aria-label', sheet.title);
  $('sheet').replaceChildren(el('header', {}, el('h2', {}, sheet.title), iconButton('close', `Close ${sheet.title}`, () => send({ type: 'shut' }))), el('div.sheet-body', { tabIndex: sheet.foot ? 0 : null }, sheet.node), ...(sheet.foot ? [sheet.foot] : []));
  sheet.mounted?.($('sheet').querySelector('.sheet-body'));
  $('sheet').querySelector('.sheet-body').scrollTop = scroll;
  if (!keep) focusSheet();
}
const focusSheet = () => ($('sheet').querySelector(sheet?.first ?? '.sheet-body :is(button,input,select)') ?? $('sheet').querySelector('button'))?.focus({ focusVisible: false, preventScroll: true });

// ---------- what a line in the command bar does
/** In the preview nothing really happens, and the notice says so. */
const tell = (did, would) => app.notice(app.live ? did : `In the app on your Mac this ${would}.`);
const opening = async (args, name) => {
  backs++; send({ type: 'away' }); await handing.catch(() => {}); // nobody brings the app from before forward now
  const r = await run(app.desk, 'open', args).catch((e) => ({ code: 1, err: e.message }));
  if (r.code !== 0) { app.trouble(`${name} did not open: ${r.err.trim().split('\n').at(-1) || 'macOS refused'}`); given = giveBack(); } else if (!app.live) tell('', `opens ${name}`);
};
const ACTS = {
  routine: ({ id }) => app.startRoutine(app.routines.find((r) => r.id === id)),
  timer({ minutes, name }) { app.timers.add(minutes, name); send({ type: 'toggle' }); app.notice(`Timer set${name ? ` for ${name}` : ''}: ${minutes < 1 ? `${Math.round(minutes * 60)} s` : duration(Math.round(minutes * 100) / 100)}.`); },
  cancelTimer: ({ id }) => app.cancelTimer(id),
  async note({ text }, typed = `note ${text}`) {
    send({ type: 'toggle' });
    try { await addPage(app.desk, { kind: 'page', title: text.length > 70 ? `${text.slice(0, 70)}…` : text, body: text.length > 70 ? text : '' }); tell('Saved to Ledge.', 'is saved to Ledge'); }
    catch (e) { bar.keep(typed); app.trouble(`The note was not saved: ${e.message}. Your text is still in the command bar.`); }
  },
  app: ({ path, name }) => opening([path], name),
  link: ({ url }) => opening([url], new URL(url).hostname),
  async copy({ text }) { try { await app.copy(text); app.notice(`${text} copied.`); } catch { app.trouble(`Copying did not work. The result is ${text}`); } send({ type: 'toggle' }); },
  sheet: ({ sheet: name }) => send({ type: 'open', sheet: name }),
  hide: () => send({ type: 'hide' }),
  stop: () => app.stopRoutine(),
};

// ---------- timers, notices, sound
function timersChanged(all) { save('timers', all); panels.draw('timers'); drawTray(); setAlarm(); }
function setAlarm() { wake?.(app.layer.at === 'hidden' || document.hidden ? running(app.timers.all)[0]?.end ?? null : null); }
function ring(t, late) {
  const text = `${t.name || 'Timer'} is done${late ? `, since ${new Date(t.end).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}` : ''}.`;
  if (!popUp().has('timers')) app.notice(text); // its card says it
  notify(text); if (app.settings.sound) app.ring();
}
const allowed = async (name) => (await app.desk.d.permissions.state(name)) === 'granted';
/** Resolves whether macOS took it. */
async function notify(body) {
  try { if (!app.live || !(await allowed('notifications'))) return false; await app.desk.d.notification.show({ body: body.length > 300 ? `${body.slice(0, 299)}…` : body }); return true; }
  catch (e) { console.warn('notification:', e.message); return false; }
}

// ---------- files. The preview has none.
function save(name, value) { files?.[name].save(value).catch((e) => { console.warn(e); app.trouble('Your change was not saved. Check the free space on your Mac.'); }); }
async function openFiles() {
  const file = (name, parse) => jsonFile(app.desk, `${SUPPORT}/overhang/${name}.json`, parse), all = { settings: file('settings', parseSettings), routines: file('routines', parseRoutines), approvals: file('approvals', parseApprovals), timers: file('timers', parseTimers) };
  const [settings, routines, approvals, timers] = await Promise.all(Object.values(all).map((f) => f.load()));
  Object.assign(app, { settings, routines, approvals }); app.timers.load(timers); files = all;
}
async function findApps() {
  const places = ['/Applications', '/Applications/Utilities', '/System/Applications', '/System/Applications/Utilities', '~/Applications'];
  const all = await Promise.all(places.map((p) => app.desk.d.fs.readdir(p).then((l) => l.filter((x) => x.name.endsWith('.app')).map((x) => ({ name: x.name.slice(0, -4), path: `${p.replace(/^~/, app.desk.home)}/${x.name}` })), () => [])));
  app.apps = [...new Map(all.flat().reverse().map((a) => [a.name, a])).values()].sort((a, b) => a.name.localeCompare(b.name)); bar.draw();
}

// ---------- the ways in: shortcuts and menu bar
function ownerName(who) { return PANELS[who]?.title ?? 'the command bar'; }
/** who: 'main' or the panel these keys belong to. */
function pressed(who, k) {
  if (app.recording && app.layer.at === 'active') { app.recording(k); return; }
  if (who !== 'main') { flip(who, k); return; }
  if (app.layer.at !== 'active') findApps();
  send({ type: 'toggle' });
}
/** A panel comes, or goes when it is there. With nothing on the screen it always comes. At the edge its card pops out. */
function flip(id, k) {
  const { at } = app.layer, { title, view } = PANELS[id], { places } = app.settings; if (at === 'setup') return;
  const on = at === 'hidden' || !places.find((p) => p.id === id).on;
  app.set({ places: places.map((p) => (p.id === id ? { ...p, on } : p)) }); send({ type: 'peek' });
  if (on && app.layer.at === 'edge') { pops.pop(id, Date.now()); popUp(); }
  if (!on) app.notice(`${title} is hidden. ${label(k)} brings it back.`);
  else if (at !== 'active' && view(app, app.reading(id)).quiet) app.notice(`${title} is on. It appears once it has something to show.`); // outside the command bar empty panels are left out
}
/** Says whose saved keys another app has. */
function tellTaken(lost) {
  if (lost.length) app.trouble(`Another app has the keys for ${new Intl.ListFormat('en-GB').format(lost.map((who) => `${ownerName(who)} (${label(app.keys.of(who))})`))}. Pick others in Settings${trayOn ? ', from the menu bar' : ''}.`);
}
let picture;
function drawTray() {
  if (!trayOn) return;
  const now = running(app.timers.all), at = app.layer.at, busy = app.runner.run?.at === 'running', left = (t) => countdown(Math.max(0, t.end - Date.now())).replace(/^(\d+):\d\d$/, (_, m) => `${+m + 1} min`);
  const title = now[0] ? left(now[0]) : '', sign = JSON.stringify([title, at, busy, now.map((t) => [t.name, left(t)]), app.routines.map((r) => [r.id, r.name])]);
  if (sign === trayShown) return; trayShown = sign;
  app.desk.d.tray.set({ icon: picture ??= trayIcon(), iconIsTemplate: true, title, toolTip: NAME, menu: [
    { label: 'Show', enabled: at !== 'active', click: () => { findApps(); send({ type: 'show' }); } }, { type: 'separator' },
    ...app.routines.map((r) => ({ label: `Start ${r.name}`, enabled: !busy, click: () => app.startRoutine(app.routines.find((x) => x.id === r.id) ?? r) })), ...(busy ? [{ label: `Stop ${app.runner.run.routine.name}`, click: () => app.stopRoutine() }] : []),
    { type: 'separator' }, ...now.map((t) => ({ label: `${t.name || 'Timer'}, ${left(t)}`, submenu: [{ label: 'Cancel Timer', click: () => app.cancelTimer(t.id) }] })), ...(now.length ? [{ type: 'separator' }] : []),
    { label: 'Settings', click: () => send({ type: 'show', sheet: 'settings' }) }, { label: 'Quit Panels', enabled: at !== 'hidden', click: () => send({ type: 'hide' }) },
  ] }).catch((e) => { trayShown = ''; console.warn('menu bar:', e.message); });
}

// ---------- the clockwork
const pops = createPops();
/** Lets a card out that needs the person, at the edge. Everywhere else what is the matter counts as seen. Returns the panels whose card is out. */
function popUp() {
  const data = (id) => app.reading(id).data ?? [], on = (id) => app.settings.places.some((p) => p.id === id && p.on), now = Date.now();
  const all = app.settings.pops ? alerts({ timers: app.timers.all, cards: data('cards'), servers: data('servers') }, now).filter((a) => on(a.id)) : [];
  const out = app.layer.at === 'edge' ? pops.update(all, now) : pops.clear(all); panels.pop(out); return out;
}
/** The pointer comes to the edge and leaves the cards. */
const follower = follow({
  edge: createEdge({ onNear: () => send({ type: 'near' }), onFar: () => send({ type: 'far' }) }), inside: (p) => panels.touches(p), held: () => app.layer.at === 'out' && panels.held(),
  async where() { if (!app.live) return pointer; const p = await app.desk.d.screen.getCursorScreenPoint(); return { x: p.x - origin.x, y: p.y - origin.y }; },
});
let checked = 0;
function tick() {
  app.timers.tick(); popUp();
  const seen = !['setup', 'hidden'].includes(app.layer.at) && !document.hidden;
  if (seen) { app.poller?.tick(wanted(app.settings)); panels.tick(); }
  drawTray(); // by the clock, not by counting beats: a hidden page gets one a minute
  if (Date.now() - checked > 10_000) { checked = Date.now(); hold?.check(); }
}

// ---------- the parts on screen
const layer = $('layer'), bar = commandBar(app), panels = board(app, layer, bar.node);
layer.append(el('section.sheet', { id: 'sheet', role: 'dialog', hidden: true }), el('p.way-out', {}, el('kbd', {}, 'Esc'), ' or a click beside the panels gives your screen back'));

function makeParts() {
  app.poller = createPoller(Object.fromEntries(Object.entries(PANELS).filter(([, p]) => p.source).map(([id, { source }]) => [id, { ...source, read: (signal, before) => source.read({ desk: stoppable(app.desk, signal), settings: app.settings, signal }, before) }])),
    (id) => { try { panels.draw(id === 'events' ? 'now' : id, true); popUp(); } catch (e) { panic(e); } });
  app.runner = createRunner({ allowed: (s, text) => app.approvals[s.id] === text,
    context: (signal) => ({ desk: stoppable(app.desk, signal), apps: app.apps, kept: [], timer: (m, n) => app.timers.add(m, n), sleep: sleeper(signal) }),
    onChange(r) { panels.rope(r && rope(app, r)); if (r) sheet?.run?.(r); bar.draw(); drawTray(); } });
}

layer.addEventListener('pointerup', (e) => { if (e.button === 0 && downOutside && outside(e.target)) send({ type: 'outside' }); });
const outside = (n) => !n.closest('.panel, #bar, .sheet, .k-toasts, button, a');
let downOutside = false;
layer.addEventListener('pointerdown', (e) => { downOutside = outside(e.target); });
addEventListener('keydown', (e) => {
  if (e.isComposing || !['active', 'out'].includes(app.layer.at)) return;
  if (e.key === 'Escape' && !e.defaultPrevented) { e.preventDefault(); send({ type: 'escape' }); }
});
addEventListener('blur', () => { if (app.live) send({ type: 'blur' }); });
addEventListener('focus', () => { if (app.live) usePermissions().catch((e) => console.warn(e)); });
document.addEventListener('visibilitychange', setAlarm);
addEventListener('online', () => app.poller?.hurry());
addEventListener('resize', () => panels.wire(app.layer.at === 'active' && !app.layer.open));

// ---------- starting
async function usePermissions() {
  trayOn = await allowed('menu-bar'); drawTray();
  if (!app.keys.waiting()) return;
  const lost = await app.keys.claim(); if (app.keys.waiting()) return;
  tellTaken(lost); if (app.layer.open === 'settings') app.reopen(); // it still says that they are not allowed
}
/** Full access and floating are needed, and one way to call it. */
async function ready() { const p = await app.desk.d.permissions.state(); return p['full-access'] === 'granted' && p.overlay === 'granted' && (p.shortcuts === 'granted' || p['menu-bar'] === 'granted'); }

async function takeWindow() {
  const d = app.desk.d, { reloading, applied } = await d.window.setOptions(WINDOW);
  if (reloading) return false;
  if (applied === 'next_open') throw new Error(`Close ${NAME} and open it once more, so that it can float over your windows.`);
  hold = createHold({ win: d.window, screens: d.screen, hasFocus: () => document.hasFocus(), spare: () => ({ x: screen.availLeft ?? 0, y: screen.availTop ?? 0, width: screen.availWidth, height: screen.availHeight }),
    onFit(insets, bounds, shape) { // clicks pass through by now, so the page may become see-through
      origin = bounds; const clear = app.layer.at !== 'setup'; document.documentElement.toggleAttribute('data-clear', clear);
      if (shape === 'screen') for (const [k, v] of Object.entries(insets)) document.documentElement.style.setProperty(`--in-${k}`, `${v}px`);
      requestAnimationFrame(() => panels.wire(app.layer.at === 'active' && !app.layer.open));
    },
    onFault: panic, onLost: () => send({ type: 'blur' }) });
  d.window.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true }).catch((e) => console.warn('workspaces:', e.message));
  return true;
}

function showSetup(message = '') {
  const start = el('button.ct-btn', { type: 'button', disabled: true, onclick: () => { start.disabled = true; startOnMac().catch(cannotStart); } }, `Start ${NAME}`), list = el('ul.k-steps'), p = app.desk.d.permissions;
  const ask = async (name) => { if ((await p.state(name)) === 'prompt') await askAccess(app.desk); else await p.manage(); if ((await p.state(name)) !== 'granted') throw new Error('It is still off. Press the button again to change that.'); };
  $('setup').replaceChildren(el('div.cover', { 'aria-hidden': 'true' }, el('img', { src: 'ds/art/sun-torn.svg', alt: '' }), el('img', { src: 'ds/art/matterhorn.webp', alt: '' }), el('img', { src: 'ds/art/climber-ink.svg', alt: '' })),
    el('div.setup-body', {}, el('h1', {}, `Set Up ${NAME}`), message && el('p.trouble', { role: 'alert' }, message), el('p', {}, 'A slim strip waits at the left edge of your screen, and your clicks go through it. Point at it and the cards slide out. The shortcut opens a command bar, Escape gives the screen back.'), list), el('footer', {}, start));
  setupList(list, [
    { id: 'access', title: 'Access To Your Mac', detail: 'To read battery, disk and Ledge, ask your servers, and open apps in a routine.', label: 'Allow', check: () => p.state('full-access').then((s) => s === 'granted'), act: () => ask('full-access') },
    { id: 'overlay', title: 'Float Over Other Windows', detail: 'So that the strip and the cards stay on top, on every desktop.', label: 'Allow', check: () => p.state('overlay').then((s) => s === 'granted'), act: () => ask('overlay') },
    { id: 'way', title: 'A Way To Call It', detail: `The shortcut ${label(app.settings.shortcut)}, or the icon in the menu bar. One of them is enough.`, label: 'Allow', check: async () => (await p.state('shortcuts')) === 'granted' || (await p.state('menu-bar')) === 'granted', act: () => ask('shortcuts') },
    { id: 'notes', title: 'Notifications', detail: 'Optional. For a timer that ends while nothing is on the screen.', label: 'Allow', optional: true, check: () => p.state('notifications').then((s) => s === 'granted'), act: () => ask('notifications') },
  ], (all) => { start.disabled = !all; });
  see(); document.documentElement.removeAttribute('data-clear');
  if (hold) hold.apply(windowFor(app.layer));
}
const cannotStart = (e) => { console.warn(e); app.live = false; send({ type: 'setup' }); showSetup(`${NAME} could not start: ${e.message}`); };

async function startOnMac() {
  const { desk } = app; desk.home ||= await desk.d.os.homedir();
  if (!hold && !(await takeWindow())) return; // the page reloads by itself and comes back here
  await openFiles();
  app.layer = { ...app.layer, rest: app.settings.rest }; app.live = true;
  makeParts(); wake = alarm(desk, () => app.timers.tick()); panels.arrange(); findApps();
  const lost = await app.keys.claim(); await usePermissions();
  send({ type: 'ready' });
  if (!trayOn && app.keys.problem('main')) { send({ type: 'show', sheet: 'settings' }); app.notice('The shortcut does not work, so there is no way to call the command bar. Pick other keys or allow the menu bar icon.'); }
  else if (lost.length) tellTaken(lost);
  else if (!localStorage.getItem('seen')) { localStorage.setItem('seen', '1'); send({ type: 'show' }); }
  tick(); setInterval(tick, 1000);
}
async function startPreview(install, line = '') {
  document.body.dataset.kind = 'web';
  const { drawnDesk } = await import('./drawndesk.js');
  app.desk = pretendDesk(install); app.settings = sampleSettings(); app.layer = first(app.settings.rest); app.routines = parseRoutines(undefined);
  makeParts(); app.timers.load(sampleTimers()); panels.arrange(); findApps();
  drawDesk = () => $('desk').replaceChildren(drawnDesk(app)); drawDesk(); $('desk').hidden = false; await app.keys.claim();
  const typing = (n) => n.matches?.('textarea,input:not([type=checkbox],[type=radio])') && !!n.value; // Option+Shift+W is also a character. An empty field, like the command bar as it opens, has nobody typing yet
  addEventListener('keydown', (e) => {
    if (e.repeat || e.isComposing || e.defaultPrevented || app.recording || typing(e.target)) return;
    const { accel } = fromKeys(e); if (accel && app.keys.press(accel)) e.preventDefault();
  });
  for (const type of ['pointermove', 'pointerdown']) addEventListener(type, (e) => { pointer = { x: e.clientX, y: e.clientY }; }, { passive: true });
  document.documentElement.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') pointer = null; }); // a finger that was lifted still counts as being there
  if (line) { $('strip').hidden = false; $('strip').textContent = line; } else installStrip($('strip'), app.desk, NAME);
  send({ type: 'ready' });
  tick(); setInterval(tick, 1000);
}

async function boot() {
  setTheme(savedTheme());
  const slow = setTimeout(() => { $('boot').firstElementChild.textContent = 'Still connecting. This can take a minute.'; }, 4000);
  window.claude?.use('sample').then((s) => { app.sample = s; bar.draw(); }, () => {});
  const desk = await openDesk(); clearTimeout(slow);
  if (desk.kind === 'web') return startPreview(desk.install);
  if (!desk.mac) return startPreview(null, 'Overhang needs a Mac to float over the screen and to run routines. On this computer you see sample data.');
  app.desk = desk; document.body.dataset.kind = 'app';
  appIcon().then((draw) => setIcon(desk, draw)).catch((e) => console.warn(e));
  if ((await desk.d.permissions.state('overlay')) === 'granted' && !(await takeWindow())) return;
  if (await ready()) await startOnMac(); else showSetup();
}
boot().catch((e) => { if (app.desk?.kind === 'app') cannotStart(e); else { console.warn(e); $('boot').firstElementChild.textContent = `Overhang could not start: ${e.message}`; } });
