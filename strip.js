// The strip at the edge of the screen: an icon and a few characters for every panel that has something to say. What it says is the panel's brief, in panels.js.
import { el } from './kit.js';
import { PANELS } from './panels.js';
import { icon, langOf } from './ui.js';

/** @param onPoint (id) => void   the pointer came to that panel's item */
export function edgeStrip(app, onPoint) {
  const node = el('ul', { id: 'edge', 'aria-label': 'Overhang at the edge', hidden: true }), items = new Map(); // items: panel to {li, attrs}. They stay, and only what is new is put in, so nothing under the pointer is replaced
  function item(id) { const x = { li: el('li', { onpointerenter: () => onPoint(id) }), attrs: null }; items.set(id, x); return x; }
  function fill(id, { text, say, tone = '', attrs = {} }) {
    const x = items.get(id) ?? item(id), { li } = x, sign = JSON.stringify(attrs), lang = langOf(say);
    if (x.attrs !== sign) { x.attrs = sign; li.replaceChildren(icon(id), el('span', attrs)); }
    if (li.lastChild.textContent !== text) li.lastChild.textContent = text;
    if (li.title !== say) { li.title = say; li.setAttribute('aria-label', say); if (lang) li.lang = lang; else li.removeAttribute('lang'); }
    li.dataset.tone = tone; return li;
  }
  return {
    node,
    /** @param ids the panels that can be seen, in the order of the column */
    draw(ids) {
      const now = ids.flatMap((id) => { const b = PANELS[id].brief?.(app, app.reading(id)); return b ? [fill(id, b)] : []; });
      if (now.length !== node.children.length || now.some((li, i) => li !== node.children[i])) node.replaceChildren(...now);
      node.hidden = !now.length;
    },
  };
}
