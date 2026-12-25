// The drawn screen behind the layer, outside the installed app: a wallpaper, a menu bar with our icon in it, and two plain windows that can be clicked through the panels.
import { el } from './kit.js';
import { icon } from './ui.js';
import { countdown } from './readings.js';
import { label } from './shortcut.js';
import { running } from './timers.js';

const lift = (e) => { const w = e.currentTarget; w.parentNode.querySelectorAll('.d-win').forEach((x) => x.toggleAttribute('data-front', x === w)); };
const win = (cls, name) => el(`div.d-win.${cls}`, { onpointerdown: lift, 'data-front': cls === 'one' ? '' : null }, el('div.d-bar', {}, el('i'), el('i'), el('i'), el('span', {}, name)), el('div.d-page'));

export function drawnDesk(app) {
  const menu = el('div.d-menu', { role: 'menu', hidden: true }), open = (on) => { menu.hidden = !on; b.setAttribute('aria-expanded', String(on)); if (on) fill(); };
  const item = (text, run) => el('button', { type: 'button', role: 'menuitem', onclick: () => { open(false); run(); } }, text);
  const b = el('button.d-item', { type: 'button', 'aria-haspopup': 'menu', 'aria-expanded': 'false', onclick: () => open(menu.hidden) }, icon('rope'), 'Overhang');
  function fill() {
    menu.replaceChildren(item(`Show  ${label(app.settings.shortcut)}`, () => app.send({ type: 'show' })), ...app.routines.map((r) => item(`Start ${r.name}`, () => app.startRoutine(r))),
      ...running(app.timers.all).map((t) => item(`Cancel ${t.name || 'Timer'}, ${countdown(t.end - Date.now())}`, () => app.cancelTimer(t.id))), item('Settings', () => app.send({ type: 'show', sheet: 'settings' })), item('Quit Panels', () => app.send({ type: 'hide' })));
  }
  menu.addEventListener('keydown', (e) => { if (e.key === 'Escape') { open(false); b.focus(); } });
  return el('div.d-all', { onclick: (e) => { if (!menu.contains(e.target) && !b.contains(e.target)) open(false); } },
    el('div.d-art', { 'aria-hidden': 'true' }, el('img.d-sun', { src: 'ds/art/sun-torn.svg', alt: '' }), el('img.d-peak', { src: 'ds/art/matterhorn.webp', alt: '' })),
    win('two', 'Untitled 2'), win('one', 'Untitled 1'), el('div.d-top', {}, b, menu, el('span.ct-note', {}, `${app.settings.rest === 'edge' ? 'Point at the left edge to see the cards. ' : ''}${label(app.settings.shortcut)} opens the command bar`)));
}
