// The command bar: shows what Enter will do while you type.
import { el } from './kit.js';
import { askPrompt, readSuggestion, understand } from './line.js';
import { iconButton, icon, langOf } from './ui.js';

export function commandBar(app) {
  let rows = [], at = 0, claude = null, call = null, kept = load(), keptShown = false; // claude: null, {for:line, state:'asking'} or {for:line, state:'told', match} or {for:line, state:'silent', why}
  const list = el('ul.found', { id: 'found', role: 'listbox', 'aria-label': 'What Enter does' });
  const input = el('input', { id: 'line', type: 'text', role: 'combobox', autocomplete: 'off', placeholder: 'timer 25 physics', 'aria-label': 'Command', 'aria-controls': 'found', 'aria-expanded': 'true', 'aria-autocomplete': 'list',
    oninput: () => { if (keptShown) keep(''); drop(); at = 0; draw(); },
    onkeydown: (e) => {
      if (e.isComposing) return;
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (rows.length) { at = (at + (e.key === 'ArrowDown' ? 1 : -1) + rows.length) % rows.length; mark(); } }
      if (e.key === 'Enter') { e.preventDefault(); if (!e.repeat) pick(at); }
    } });

  input.spellcheck = false;

  /** A line that could not be carried out waits here, also over a restart, until it is changed or done. */
  function load() { try { return localStorage.getItem('unsaved') ?? ''; } catch { return ''; } }
  function keep(line) { kept = line; keptShown = false; try { if (line) localStorage.setItem('unsaved', line); else localStorage.removeItem('unsaved'); } catch { /* until the next restart */ } if (line && !input.value) empty(); }
  function empty() { input.value = kept; keptShown = !!kept; }
  /** Ends a question to Claude that nobody waits for any more. */
  function drop() { call?.abort(); call = null; claude = null; }

  function draw() {
    const line = input.value.trim(), found = understand(input.value, app.world());
    rows = found;
    if (line && app.sample && found.length <= 1 && (found[0]?.id ?? 'web') === 'web') {
      const c = claude?.for === line ? claude : null;
      if (c?.state === 'told') rows = [{ ...c.match, kind: 'Claude', detail: c.match.detail || 'What Claude thinks you meant' }, ...found];
      else rows = [...found, { id: 'ask', kind: 'Claude', title: { asking: 'Asking Claude', silent: 'Claude could not tell' }[c?.state] ?? 'Ask Claude What You Meant', detail: c?.why ?? 'Sends this line and the names of your routines', act: { do: 'ask' } }];
    }
    at = Math.min(at, Math.max(0, rows.length - 1));
    list.replaceChildren(...rows.map((m, i) => el('li', { id: `found-${i}`, role: 'option', onpointermove: () => { if (at !== i) { at = i; mark(); } }, onclick: () => pick(i) },
      el('span.what', { lang: langOf(m.title) }, m.title), m.detail && el('span.how', {}, m.detail), el('span.kind', {}, m.kind))));
    input.lang = langOf(input.value) ?? 'en';
    mark();
  }
  function mark() {
    [...list.children].forEach((li, i) => li.setAttribute('aria-selected', String(i === at)));
    if (rows.length) input.setAttribute('aria-activedescendant', `found-${at}`); else input.removeAttribute('aria-activedescendant');
  }
  async function pick(i) {
    const m = rows[i]; if (!m) return;
    if (m.act.do === 'fill') { input.value = m.act.text; at = 0; draw(); input.focus(); return; }
    if (m.act.do === 'ask') return ask();
    const typed = input.value; if (keptShown) keep(''); drop(); empty(); at = 0; app.act(m, claudeSaid(m) ? undefined : typed); draw();
  }
  const claudeSaid = (m) => m.kind === 'Claude';
  async function ask() {
    const line = input.value.trim(); if (claude?.for === line && claude.state === 'asking') return;
    drop(); const mine = claude = { for: line, state: 'asking' }, stop = call = new AbortController(); draw();
    let next, t;
    try {
      const late = new Promise((_, no) => { t = setTimeout(() => { no(new Error('Claude did not answer in time.')); stop.abort(); }, 25_000); });
      const match = readSuggestion(await Promise.race([app.sample.json(askPrompt(line, app.routines), { modelTier: 'quick', cache: false, signal: stop.signal }), late]), app.world());
      next = match ? { for: line, state: 'told', match } : { for: line, state: 'silent', why: 'Try other words' };
    } catch (e) { next = { for: line, state: 'silent', why: `No answer${e?.message ? `: ${e.message}` : ''}` }; }
    clearTimeout(t); if (claude !== mine) return; // the line changed meanwhile
    call = null; claude = next; at = 0; draw();
  }
  const node = el('div', { id: 'bar' },
    el('div.type', {}, icon('prompt'), input, iconButton('rope', 'Routines', () => app.send({ type: 'open', sheet: 'routines' })), iconButton('gear', 'Settings', () => app.send({ type: 'open', sheet: 'settings' })), iconButton('close', 'Give the screen back', () => app.send({ type: 'escape' }))),
    list);
  empty(); draw();
  return { node, draw, focus: () => input.focus(), keep, pause() { if (call) drop(); }, clear() { drop(); empty(); at = 0; input.blur(); draw(); } };
}
