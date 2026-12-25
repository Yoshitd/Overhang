// The settings sheet. Built fresh each time it opens; every change counts at once.
import { el, savedTheme, THEMES } from './kit.js';
import { goodUrl, MOST_SERVERS, newId, PLACES, SLOTS } from './data.js';
import { findCity, PANELS } from './panels.js';
import { sshHosts } from './readings.js';
import { fromKeys, label } from './shortcut.js';
import { button, choice, iconButton, langOf, select, toggle } from './ui.js';

const WHERE = Object.fromEntries(SLOTS.map((s) => [s, `${{ t: 'Top', m: 'Middle', b: 'Bottom' }[s[0]]} ${{ l: 'left', c: 'centre', r: 'right' }[s[1]]}`]));
const section = (title, ...kids) => el('section', {}, el('h3', {}, title), ...kids);
const hint = (...t) => el('p.hint', {}, ...t);

/** The keys of one shortcut, the button that records new ones, and a line on how that went. who: 'main', or a panel's id with its title: those keys can be removed. */
function recorder(app, who, title) {
  const show = el('kbd'), note = el('p.hint', { role: 'status' });
  const b = button('', () => {
    if (b.dataset.on) return stop();
    b.dataset.on = '1'; app.recording = (keys) => (keys ? take(keys) : stop()); draw(`Press the new keys now. Escape ${app.keys.of(who) ? 'keeps the old ones' : 'cancels'}.`);
  });
  const off = title && iconButton('trash', `Remove Keys for ${title}`, () => { b.focus(); take(''); });
  function draw(text = '') {
    const keys = app.keys.of(who), on = !!b.dataset.on;
    show.hidden = !keys; show.textContent = label(keys); note.textContent = text || app.keys.problem(who);
    b.textContent = on ? 'Press The Keys' : keys ? 'Change' : 'Add Keys';
    if (title) { off.hidden = on || !keys; b.setAttribute('aria-label', `${b.textContent}${on || !keys ? '' : ' Keys'} for ${title}`); }
  }
  function stop(text) { delete b.dataset.on; app.recording = null; draw(text); }
  /** The answer may come when the next recording is already on, here or in another row, and must not end it. */
  function take(keys) { stop(keys && 'Asking macOS for these keys'); app.keys.change(who, keys).then((why) => { if (!b.dataset.on) draw(why); }); }
  b.onkeydown = (e) => {
    if (!b.dataset.on) return;
    if (e.code === 'Tab') { stop(); return; }
    e.preventDefault(); e.stopPropagation();
    if (e.code === 'Escape') { stop(); return; }
    const k = fromKeys(e); if (k.problem) note.textContent = k.problem;
    if (k.accel) take(k.accel);
  };
  b.onblur = () => { if (b.dataset.on) stop(); };
  draw();
  return { controls: [show, b, off], note };
}

function servers(app) {
  const list = el('ul.rows'), note = el('p.hint', { role: 'status' }), input = el('input.ct-input.k-input', { placeholder: 'example.org', 'aria-label': 'Address of a website', autocomplete: 'off' }), hosts = el('div');
  const put = (next) => { app.set({ servers: next }); app.poller.refresh('servers', true); draw(); };
  const add = (s) => { if (app.settings.servers.length >= MOST_SERVERS) note.textContent = `${MOST_SERVERS} servers is the most. Remove one first.`; else put([...app.settings.servers, { id: newId(), ...s }]); };
  function draw() {
    const now = app.settings.servers;
    list.replaceChildren(...now.map((s) => el('li', {}, el('span', {}, s.host ?? s.url), el('span.ct-note', {}, s.kind === 'ssh' ? 'ssh' : 'website'), iconButton('trash', `Remove ${s.host ?? s.url}`, () => { put(now.filter((x) => x !== s)); app.notice('Removed.', { label: 'Undo', run: () => put(now) }); }))));
  }
  app.desk.d.fs.readFile('~/.ssh/config', 'utf8').then(sshHosts, () => []).then((names) => {
    if (!names.length) { hosts.replaceChildren(hint('Servers from ~/.ssh/config appear here once that file has some.')); return; }
    const pick = el('select.ct-input.k-input', { 'aria-label': 'A host from your ssh settings' }, names.map((n) => el('option', { value: n }, n)));
    hosts.replaceChildren(el('div.setting', {}, pick, button('Watch Host', () => { if (!app.settings.servers.some((s) => s.host === pick.value)) add({ kind: 'ssh', host: pick.value }); })));
  });
  draw();
  return section('Servers', hint('Overhang asks a website for its page, and a host over ssh for its load, memory, disk and containers. It never changes a server.'), list,
    el('form.setting', { onsubmit: (e) => { e.preventDefault(); const url = goodUrl(input.value); if (!url || !url.includes('.') && !url.includes('localhost')) { note.textContent = 'That is not a web address. Type one like example.org'; return; } note.textContent = ''; input.value = ''; add({ kind: 'web', url }); } }, input, button('Watch Website', null, 'outline', { type: 'submit' })), note, hosts);
}

function weather(app) {
  const now = el('p.hint'), note = el('p.hint', { role: 'status' }), input = el('input.ct-input.k-input', { placeholder: 'Sofia', 'aria-label': 'City', autocomplete: 'off' }), found = el('ul.rows');
  const put = (city) => { app.set({ city }); app.poller.refresh('weather', true); draw(); };
  function draw() { const c = app.settings.city; now.replaceChildren(...(c ? ['Showing ', el('strong', { lang: langOf(c.name) }, c.name), '. ', el('button.k-link', { type: 'button', onclick: () => put(null) }, 'Turn Off')] : ['Off. Its place is sent to open-meteo.com once you choose a city.'])); }
  draw();
  return section('Weather', now, el('form.setting', { onsubmit: async (e) => {
    e.preventDefault(); if (!input.value.trim()) return; note.textContent = 'Looking for it'; found.replaceChildren();
    try {
      const all = await findCity(app.desk, input.value.trim()); note.textContent = all.length ? '' : 'No city by that name. Try its English name.';
      found.replaceChildren(...all.map((c) => el('li', {}, el('span', { lang: langOf(c.name) }, c.name), button('Choose', () => { put(c); found.replaceChildren(); input.value = ''; }))));
    } catch (err) { note.textContent = err.message; }
  } }, input, button('Find City', null, 'outline', { type: 'submit' })), note, found);
}

export function settingsSheet(app) {
  const { settings: s } = app;
  const place = (id, patch) => app.set({ places: app.settings.places.map((p) => (p.id === id ? { ...p, ...patch } : p)) });
  const main = recorder(app, 'main'), on = {};
  const row = ({ id, on: is, slot }) => {
    const { title } = PANELS[id], keys = recorder(app, id, title); on[id] = toggle(title, is, (x) => place(id, { on: x }));
    return el('li', {}, on[id], select(`Where ${title} goes`, WHERE, slot, (to) => place(id, { slot: to })), el('div.keys', {}, keys.controls), keys.note);
  };
  const pops = toggle('A card pops out when it needs you', s.pops, (x) => app.set({ pops: x })), popping = () => { pops.hidden = app.settings.rest !== 'edge'; }; popping();
  const node = el('div.settings', {},
    section('Opening', el('div', {}, el('div.setting', {}, el('span', {}, 'Shortcut'), main.controls), main.note),
      el('div.setting.wide', {}, el('span', {}, 'When you let go of it'), choice('When you let go of it', { edge: 'Edge Strip', cards: 'Cards Stay', hidden: 'Nothing Stays' }, s.rest, (rest) => { app.set({ rest }); app.send({ type: 'rest', rest }); popping(); })),
      hint('Edge Strip leaves a slim strip at the left edge: point at it and the cards slide out. Cards Stay leaves every card at its place, and clicks go through them. Nothing Stays leaves the screen empty.'), pops),
    section('Panels', el('ul.rows', {}, s.places.map(row)),
      button('Put Them Back', () => { app.set({ places: PLACES }); app.reopen(); }), hint('The keys of a panel show or hide it from any app. With the command bar open you can also drag a panel by its title, or move it with the arrow keys. The strip has the same order, left side first.')),
    section('Calendar', toggle("Today's events in Now", s.calendar, (calendar) => { app.set({ calendar }); app.poller.refresh('events', true); }), hint('macOS asks once whether Overhang may read Calendar. An event that repeats shows only on the day it was first made for.')),
    weather(app), servers(app),
    section('Timers', toggle('Sound when a timer ends', s.sound, (sound) => app.set({ sound })), button('Play It', () => app.ring())),
    section('Colours', choice('Colours', Object.fromEntries(THEMES.map((t) => [t, t[0].toUpperCase() + t.slice(1)])), savedTheme(), (t) => app.theme(t))),
    app.live && section('Permissions', button('Open Permissions', () => app.desk.d.permissions.manage())));
  return { title: 'Settings', node, close: () => app.recording?.(),
    /** A panel came or went by its own keys. Only the switches change, so nothing that is being typed here is lost. */
    places: () => app.settings.places.forEach((p) => { on[p.id].firstChild.checked = p.on; }) };
}
