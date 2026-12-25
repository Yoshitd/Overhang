// Icons and the small controls used by more than one view.
import { el } from './kit.js';

const PATHS = {
  gear: 'M4 7h9M17 7h3M4 17h3M11 17h9M13 7a2 2 0 1 0 4 0 2 2 0 1 0-4 0M7 17a2 2 0 1 0 4 0 2 2 0 1 0-4 0',
  playing: 'M9 17.500v-12l10-2v12M4 17.500a2.500 2.500 0 1 0 5 0 2.500 2.500 0 1 0-5 0M14 15.500a2.500 2.500 0 1 0 5 0 2.500 2.500 0 1 0-5 0', work: 'M7 8.500v7M17 10.500c0 4.500-10 1.500-10 5M7 3.500a2.500 2.500 0 1 0 .01 0M7 15.500a2.500 2.500 0 1 0 .01 0M17 5.500a2.500 2.500 0 1 0 .01 0',
  rope: 'M8 3v18M8 6a2 2 0 1 0 .01 0M8 14a2 2 0 1 0 .01 0M13 8h7M13 16h7', close: 'M6 6l12 12M18 6 6 18', stop: 'M7 7h10v10H7z', play: 'M8 5.5v13l10-6.5z',
  up: 'M6 14.5 12 8.5l6 6', down: 'M6 9.5l6 6 6-6', trash: 'M4.5 6.5h15M9.5 6.5v-3h5v3M6.5 6.5l1 14h9l1-14M10 10.5v6M14 10.5v6', grip: 'M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01',
  hide: 'M4 4l16 16M9.5 6a9.6 9.6 0 0 1 2.5-.3c5 0 8 4.300 9 6.300-.4.900-1.200 2.200-2.500 3.400M6 8C4.400 9.300 3.400 11 3 12c1 2 4 6.300 9 6.300 1.300 0 2.500-.3 3.500-.7', prompt: 'M5 6l6 6-6 6M13 18h6',
  now: 'M12 3.5a8.5 8.5 0 1 0 .01 0M12 7.5V12l3 2', timers: 'M6.5 3.5h11M6.5 20.5h11M8 3.5V7l4 5 4-5V3.5M8 20.5V17l4-5 4 5v3.5', // these six stand for the panels of the same name
  weather: 'M7.5 18.5a4 4 0 0 1-.6-7.95 5.5 5.5 0 0 1 10.7-.55 4.3 4.3 0 0 1-.6 8.5z', mac: 'M5 5.5h14v10H5zM2.5 19h19',
  servers: 'M4 4.5h16v6H4zM4 13.5h16v6H4zM7.5 7.5h.01M7.5 16.5h.01', cards: 'M5 8.5h14v10.5H5zM12 8.5V4.5M9.5 12.5V14M14.5 12.5V14M2.5 12v3.5M21.5 12v3.5',
};
const NS = 'http://www.w3.org/2000/svg';
export function svg(tag, attrs = {}, ...kids) {
  const n = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  n.append(...kids); return n;
}
export const icon = (name) => svg('svg', { class: 'k-svg', viewBox: '0 0 24 24', 'aria-hidden': 'true' }, svg('path', { d: PATHS[name] }));
export const iconButton = (name, label, onclick, props = {}) => el('button.k-icon', { type: 'button', 'aria-label': label, title: label, onclick, ...props }, icon(name));
export const button = (label, onclick, kind = 'outline', props = {}) => el(`button.ct-btn.k-sm${kind ? `.ct-btn--${kind}` : ''}`, { type: 'button', onclick, ...props }, label);
export const toggle = (label, checked, onPick) => el('label.ct-switch', {}, el('input', { type: 'checkbox', role: 'switch', checked, onchange: (e) => onPick(e.target.checked) }), el('span', {}, label));
let group = 0;
/** One choice out of a few. options: {value: label} */
export function choice(label, options, value, onPick) {
  const name = `choice-${++group}`;
  return el('div.choice', { role: 'radiogroup', 'aria-label': label }, Object.entries(options).map(([v, t]) =>
    el('label', {}, el('input', { type: 'radio', name, value: v, checked: v === value, onchange: () => onPick(v) }), el('span', {}, t))));
}
export const select = (label, options, value, onPick) => el('select.ct-input.k-input', { 'aria-label': label, onchange: (e) => onPick(e.target.value) }, Object.entries(options).map(([v, t]) => el('option', { value: v, selected: v === value }, t)));
/** 'bg' for text with Cyrillic letters, so that it is read and shaped as Bulgarian. */
export const langOf = (s) => (/[а-я]/i.test(s) ? 'bg' : undefined);

const load = (src) => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src; });
/** Resolves draw(ctx, size): a paper overhang, someone standing on it, the pink sun behind. */
export async function appIcon() {
  const sun = await load('ds/art/sun-torn.svg');
  const probe = document.body.appendChild(document.createElement('i')); probe.dataset.theme = 'midnight';
  const css = getComputedStyle(probe), c = (n) => css.getPropertyValue(n).trim(), [night, paper, edge, ink] = [c('--bg'), c('--scrap'), c('--scrap-edge'), c('--on-scrap')]; probe.remove();
  return (g, n) => {
    g.scale(n / 256, n / 256);
    g.beginPath(); g.roundRect(20, 20, 216, 216, 48); g.fillStyle = night; g.fill(); g.clip();
    g.drawImage(sun, 70, 32, 158, 158);
    const rock = [[20, 126], [58, 118], [96, 124], [138, 116], [184, 122], [206, 130], [198, 146], [172, 152], [150, 170], [122, 176], [108, 200], [84, 210], [74, 236], [20, 236]];
    for (const [fill, dy] of [[edge, -5], [paper, 0]]) { g.beginPath(); rock.forEach(([x, y]) => g.lineTo(x + (dy && 4), y + dy)); g.closePath(); g.fillStyle = fill; g.fill(); }
    g.strokeStyle = g.fillStyle = ink; g.lineCap = g.lineJoin = 'round'; g.lineWidth = 9; // someone standing on top, both feet on the rock, one arm up
    g.stroke(new Path2D('M138 114L147 92L157 114')); g.stroke(new Path2D('M147 74L133 88M147 74L164 58')); g.lineWidth = 13; g.stroke(new Path2D('M147 72V90'));
    g.beginPath(); g.arc(146, 53, 8.5, 0, 7); g.fill();
  };
}
/** Black on transparent, for the menu bar: the overhang and the sun under it. */
export function trayIcon() {
  const c = Object.assign(document.createElement('canvas'), { width: 72, height: 72 }), g = c.getContext('2d');
  g.scale(3, 3); g.lineJoin = 'round'; g.lineWidth = 1.5;
  const rock = new Path2D('M3 3h18v4.500l-4.500.5-3 3-3.500 1-1 4L6.500 18 6 21H3z'); g.fill(rock); g.stroke(rock);
  g.lineWidth = 2; g.beginPath(); g.arc(16.8, 16.8, 3.6, 0, 7); g.stroke();
  return c.toDataURL('image/png');
}
