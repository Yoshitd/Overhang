// Thin lines from the command bar to the panels, drawn only while the layer is active. A pink mark runs along one when that panel has just read something new.
import { svg } from './ui.js';

const still = matchMedia('(prefers-reduced-motion: reduce)');

export function wires(layer, bar) {
  const node = svg('svg', { class: 'wires', 'aria-hidden': 'true' }); let paths = new Map();
  function draw(panels) {
    paths = new Map(); node.replaceChildren();
    const L = layer.getBoundingClientRect(), b = bar.getBoundingClientRect(); if (L.width < 1000) return;
    const at = (x, y) => [Math.round(x - L.left), Math.round(y - L.top)], sides = { left: [], right: [] };
    for (const [id, p] of panels) {
      const r = p.getBoundingClientRect(); if (!r.width) continue;
      if (r.right < b.left - 24) sides.left.push([id, r]); else if (r.left > b.right + 24) sides.right.push([id, r]);
    }
    for (const [side, list] of Object.entries(sides)) list.sort((a, c) => a[1].top - c[1].top).forEach(([id, r], i) => {
      const sign = side === 'left' ? -1 : 1, from = side === 'left' ? b.left : b.right, to = side === 'left' ? r.right : r.left;
      const [x0, y0] = at(from, b.top + 16 + (i + 1) * 28 / (list.length + 1)), [x1, y1] = at(to, r.top + 22), room = Math.abs(to - from), turn = Math.round(x0 + sign * room * (0.35 + 0.3 * (i + 1) / (list.length + 1)));
      const d = `M${x0} ${y0}H${turn}V${y1}H${x1}`, line = svg('path', { d }), hot = svg('path', { d, class: 'hot' });
      node.append(line, hot, svg('circle', { cx: x0, cy: y0, r: 3.5 }), svg('circle', { cx: x1 - sign * 7, cy: y1, r: 3.5 }));
      paths.set(id, hot);
    });
  }
  return {
    node, draw,
    clear() { paths = new Map(); node.replaceChildren(); },
    pulse(id) {
      const p = paths.get(id); if (!p || still.matches) return;
      const n = p.getTotalLength(); p.style.strokeDasharray = `26 ${n + 26}`;
      p.animate([{ strokeDashoffset: -n, opacity: 1 }, { strokeDashoffset: 26, opacity: 1 }], { duration: 650, easing: 'steps(18)' });
    },
  };
}
