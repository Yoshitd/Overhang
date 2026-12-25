// The panels on the screen: nine slots, or one column beside the strip at the edge. Dragging, moving with the arrow keys, and the rope of a running routine.
import { el } from './kit.js';
import { edgeStrip } from './strip.js';
import { nudge, placeIn, SLOTS } from './data.js';
import { PANELS } from './panels.js';
import { hover } from './hover.js';
import { countdown, played } from './readings.js';
import { iconButton } from './ui.js';
import { wires } from './wires.js';

const AROUND = 24; // how far beside the cards the pointer may go before they slide back
const KEYS = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' };

export function board(app, layer, bar) {
  const slots = Object.fromEntries(SLOTS.map((s) => [s, el('div.slot', { 'data-slot': s })])), shells = new Map();
  const ropeBox = el('section.panel.run', { 'aria-label': 'Running routine', hidden: true }), marks = el('div.marks', { 'aria-hidden': 'true' }, SLOTS.map(() => el('i')));
  slots.mc.append(bar); slots.bc.append(ropeBox);
  const lines = wires(layer, bar), cols = el('div', { id: 'cols' }, ['l', 'c', 'r'].map((c) => el('div.col', { 'data-col': c }, ['t', 'm', 'b'].map((r) => slots[r + c])))); hover(layer);
  const sight = (id) => shells.get(id).node.scrollIntoView?.({ block: 'nearest' }), strip = edgeStrip(app, sight), drawStrip = () => strip.draw([...cols.querySelectorAll('[data-panel]')].filter((n) => !n.hidden && n.dataset.quiet !== 'true').map((n) => n.dataset.panel));
  layer.prepend(lines.node, marks, strip.node, cols);

  for (const [id, p] of Object.entries(PANELS)) {
    if (!p.view) continue;
    const body = el('div.p-body');
    const grip = el('button.grip', { type: 'button', title: 'Drag it, or press an arrow key', 'aria-label': `${p.title}. Move with the arrow keys`, onkeydown: (e) => {
      const dir = KEYS[e.key]; if (!dir) return; e.preventDefault();
      const next = nudge(app.settings.places, id, dir); if (next !== app.settings.places) { app.set({ places: next }); grip.focus(); }
    } }, el('h2', {}, p.title));
    const node = el(`section.panel${id === 'now' ? '.ct-panel--raised' : ''}`, { 'data-panel': id, 'aria-label': p.title }, el('header', {}, grip, iconButton('hide', `Hide ${p.title}`, () => {
      const before = app.settings.places; app.set({ places: before.map((x) => (x.id === id ? { ...x, on: false } : x)) }); app.notice(`${p.title} is hidden. Settings bring it back.`, { label: 'Undo', run: () => app.set({ places: before }) });
    })), body);
    shells.set(id, { node, body, grip }); drag(node, grip, id);
  }

  function drag(node, grip, id) {
    let from = null;
    const over = (x, y) => { const L = layer.getBoundingClientRect(), n = (v, size) => Math.min(2, Math.max(0, Math.floor(v / size * 3))); return n(y - L.top, L.height) * 3 + n(x - L.left, L.width); };
    const end = (e, drop) => {
      if (!from) return; const { on } = from; from = null; node.style.translate = ''; delete node.dataset.held; delete layer.dataset.drag;
      if (!on) return;
      const slot = SLOTS[over(e.clientX, e.clientY)], mates = [...slots[slot].querySelectorAll('[data-panel]:not([hidden])')].filter((n) => n !== node);
      if (drop) app.set({ places: placeIn(app.settings.places, id, slot, mates.find((n) => { const r = n.getBoundingClientRect(); return r.top + r.height / 2 > e.clientY; })?.dataset.panel ?? null) });
      else panels.wire(true);
    };
    grip.addEventListener('pointerdown', (e) => { if (e.button === 0 && layer.clientWidth >= 760) { from = { x: e.clientX, y: e.clientY, on: false }; grip.setPointerCapture(e.pointerId); } });
    grip.addEventListener('pointermove', (e) => {
      if (!from) return; const dx = e.clientX - from.x, dy = e.clientY - from.y;
      if (!from.on && Math.hypot(dx, dy) < 5) return;
      if (!from.on) { from.on = true; layer.dataset.drag = '1'; node.dataset.held = '1'; lines.clear(); }
      node.style.translate = `${dx}px ${dy}px`; [...marks.children].forEach((m, i) => m.toggleAttribute('data-on', i === over(e.clientX, e.clientY)));
    });
    grip.addEventListener('pointerup', (e) => end(e, true)); grip.addEventListener('pointercancel', (e) => end(e, false)); grip.addEventListener('lostpointercapture', (e) => end(e, false));
    addEventListener('keydown', (e) => { if (e.key === 'Escape' && from?.on) { e.preventDefault(); end(e, false); } }, true);
  }

  function drawOne(id, fresh) {
    const s = shells.get(id); if (!s || s.node.hidden) return;
    const reading = app.reading(id), v = PANELS[id].view(app, reading), held = s.body.contains(document.activeElement) ? document.activeElement.dataset.key ?? '' : null;
    const alone = !v.nodes.length || (reading.error && !reading.data);
    s.body.replaceChildren(...(alone ? [] : v.nodes), ...(reading.error ? [el('p.trouble', {}, `${reading.error} Trying again.`)] : []));
    s.node.dataset.quiet = !!v.quiet; s.node.dataset.tone = reading.error ? 'problem' : v.tone ?? '';
    if (held !== null) (s.body.querySelector(`[data-key="${CSS.escape(held)}"]`) ?? s.body.querySelector('button') ?? s.node.querySelector('.grip')).focus();
    if (fresh && !reading.error) lines.pulse(id);
  }
  let down = false, typed = false; // typed: the last thing done was with the keyboard. A button that was clicked keeps the focus and must not keep the cards out
  layer.addEventListener('pointerdown', () => { down = true; typed = false; }, true); addEventListener('keydown', () => { typed = true; }, true);
  addEventListener('pointermove', (e) => { if (!e.buttons) down = false; }, { passive: true }); for (const over of ['pointerup', 'pointercancel', 'blur']) addEventListener(over, () => { down = false; });

  const panels = {
    /** Puts every panel into its slot, in order. */
    arrange() {
      for (const p of app.settings.places) { const { node } = shells.get(p.id); node.hidden = !p.on; const box = slots[p.slot]; if (p.slot === 'bc') box.insertBefore(node, ropeBox); else box.append(node); }
      panels.wire(document.body.dataset.at === 'active' && !document.body.dataset.open);
    },
    draw(id, fresh = false) { if (id) drawOne(id, fresh); else for (const k of shells.keys()) drawOne(k, false); drawStrip(); },
    /** Every second: only the words that a second changes, so nothing under the pointer is replaced. */
    tick() {
      const now = Date.now(), put = (n, t) => { if (n.textContent !== t) n.textContent = t; };
      for (const n of layer.querySelectorAll('[data-until]')) put(n, countdown(n.dataset.until - now));
      for (const n of layer.querySelectorAll('[data-since]')) put(n, played(n.dataset, now));
      for (const n of layer.querySelectorAll('[data-clock]')) put(n, app.time());
      for (const n of layer.querySelectorAll('[data-date]')) put(n, app.date());
      drawStrip();
    },
    /** Moving a card belongs to the whole screen. In the column its title is only a title. */
    movable(yes) { for (const { grip } of shells.values()) grip.inert = !yes; },
    /** At the edge only these cards are out. The others keep their room in the column, and it can grow, so what is out is brought into sight each time. */
    pop(ids) {
      for (const [id, { node }] of shells) { node.toggleAttribute('data-popped', ids.has(id)); if (ids.has(id)) sight(id); }
      if (!ids.size && document.body.dataset.at === 'edge') cols.scrollTop = 0;
    },
    /** Whether a point of the page is where the pointer calls the cards out, or keeps them out: the strip and a card that popped, or the strip and the whole column with some room around them. */
    touches({ x, y }) {
      const box = (n) => n.getBoundingClientRect(), on = (r, by = 0) => r.width > 0 && x >= r.left - by && x < r.right + by && y >= r.top - by && y < r.bottom + by;
      if (document.body.dataset.at !== 'out') return [strip.node, ropeBox, ...cols.querySelectorAll('[data-popped]')].some((n) => on(box(n)));
      const c = box(cols), notes = document.querySelector('.k-toasts'), seen = [...cols.querySelectorAll('.panel')].map(box).filter((r) => r.width);
      return on(box(strip.node), AROUND) || !!notes && on(box(notes), AROUND) || y >= c.top && y < c.bottom && seen.some((r) => on(r, AROUND)); // no room above and below the column: there are the menu bar and the Dock
    },
    /** Whether the person is busy with a card, wherever the pointer is: a button is down, or the keyboard is in it. */
    held: () => down || document.hasFocus() && (typed || document.activeElement?.tagName === 'SELECT') && cols.contains(document.activeElement),
    wire(on) { if (on) lines.draw(app.settings.places.filter((p) => p.on).map((p) => [p.id, shells.get(p.id).node])); else lines.clear(); },
    rope(nodes) { ropeBox.hidden = !nodes; ropeBox.replaceChildren(...(nodes ?? [])); ropeBox.querySelector('[data-state=running]')?.scrollIntoView?.({ block: 'nearest' }); },
  };
  return panels;
}
