// Which card the pointer is on: it alone is filled, by data-lit. In a glance neither the window nor the layer takes the pointer, so :hover never happens there.
// The pointer's place is compared with the cards instead, in the same way in the app and in the preview.

export function hover(layer) {
  let lit = null;
  const light = (card) => { if (card === lit) return; lit?.removeAttribute('data-lit'); lit = card; lit?.setAttribute('data-lit', ''); };
  const at = (x, y) => [...layer.querySelectorAll('.panel')].find((n) => { const r = n.getBoundingClientRect(); return x >= r.left && x < r.right && y >= r.top && y < r.bottom; }) ?? null;
  addEventListener('pointermove', (e) => {
    if (e.buttons) return; // a drag, here or below, or a finger: what was lit stays so until it is over
    light(e.target.closest?.('.sheet, .k-toasts') ? null : at(e.clientX, e.clientY)); // these lie over the cards
  }, { passive: true });
  document.documentElement.addEventListener('pointerleave', () => light(null));
  // Out of the active state nobody promises another move: macOS may refuse to pass them on, and a hidden layer gets none. So it starts clear.
  new MutationObserver(() => { if (document.body.dataset.at !== 'active') light(null); }).observe(document.body, { attributeFilter: ['data-at'] });
}
