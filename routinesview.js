// The routines sheet: a list, and an editor for the chosen one. Every change is saved as it is made.
import { el } from './kit.js';
import { exportRoutine, importRoutines, newId } from './data.js';
import { lineCount, reveal } from './reveal.js';
import { newStep, problem, STEPS } from './steps.js';
import { button, choice, icon, iconButton, langOf, toggle } from './ui.js';

const TYPES = Object.fromEntries(Object.entries(STEPS).map(([k, t]) => [k, t.name]));
let field = 0;

export function routinesSheet(app) {
  let open = app.routines.find((r) => r.id === app.lastRoutine)?.id ?? app.routines[0]?.id ?? null, importing = false;
  const list = el('nav.r-list', { 'aria-label': 'Routines' }), main = el('div.r-main'), marks = new Map();
  const current = () => app.routines.find((r) => r.id === open);
  const change = (patch) => { app.setRoutines(app.routines.map((r) => (r.id === open ? { ...r, ...patch } : r))); drawList(); };
  const changeStep = (id, patch) => change({ steps: current().steps.map((s) => (s.id === id ? { ...s, ...patch } : s)) });
  const go = (id) => { open = id; app.lastRoutine = id; importing = false; drawList(); drawMain(); };

  function drawList() {
    list.replaceChildren(el('ul', {}, app.routines.map((r) => el('li', {}, el('button', { type: 'button', 'aria-current': r.id === open && !importing ? 'true' : null, lang: langOf(r.name), onclick: () => go(r.id) }, r.name)))),
      button('New Routine', () => { const r = { id: newId(), name: 'New Routine', phrases: [], steps: [] }; app.setRoutines([...app.routines, r]); go(r.id); const n = main.querySelector('input'); n.focus(); n.select(); }),
      button('Import', () => { importing = true; drawList(); drawMain(); main.querySelector('textarea').focus(); }));
  }

  function input(step, k, f) {
    const id = `f${++field}`, v = step[k], check = () => { const p = problem(current().steps.find((s) => s.id === step.id)); marks.get(step.id)?.wrong(p); };
    const set = (x) => { changeStep(step.id, { [k]: x }); check(); };
    if (f.options) return el('div.ct-field', {}, el('span', {}, f.label), choice(f.label, f.options, v, set));
    if (typeof f.start === 'boolean') return toggle(f.label, v, set);
    const n = f.long ? el('textarea.ct-input', { id, rows: f.mono ? 3 : 2, value: v }) : el('input.ct-input.k-input', { id, value: v, ...(typeof f.start === 'number' && { type: 'number', step: 'any', min: f.lo, max: f.hi }), autocomplete: 'off' });
    if (f.apps) n.setAttribute('list', 'apps');
    n.spellcheck = !f.mono; if (f.mono) n.classList.add('mono');
    n.oninput = () => set(typeof f.start === 'number' ? (n.value === '' ? NaN : Number(n.value)) : n.value);
    return el('label.ct-field', { for: id }, f.label, n, f.hint && el('small', {}, f.hint));
  }

  function stepRow(step, i, all) {
    const type = STEPS[step.type], trouble = el('p.trouble', { role: 'status' }), state = el('p.hint', { role: 'status' });
    const move = (by) => { const next = [...current().steps], [s] = next.splice(i, 1); next.splice(i + by, 0, s); change({ steps: next }); drawMain(); main.querySelector(`[data-step="${step.id}"] [data-move="${by}"]:not(:disabled), [data-step="${step.id}"] [data-move]:not(:disabled)`)?.focus(); };
    marks.set(step.id, { wrong: (t) => { trouble.textContent = t; }, state: (t) => { state.textContent = t; } });
    const missing = problem(step); if (missing && Object.keys(type.fields).some((k) => step[k] !== type.fields[k].start)) trouble.textContent = missing;
    return el('li.step', { 'data-step': step.id }, el('div.step-top', {}, el('strong', {}, type.name),
      iconButton('up', `Move ${type.name} up`, () => move(-1), { disabled: i === 0, 'data-move': '-1' }), iconButton('down', `Move ${type.name} down`, () => move(1), { disabled: i === all.length - 1, 'data-move': '1' }),
      iconButton('trash', `Delete ${type.name}`, () => { const before = current(); change({ steps: before.steps.filter((s) => s.id !== step.id) }); drawMain(); app.notice('Step deleted.', { label: 'Undo', run: () => { app.setRoutines(app.routines.map((r) => (r.id === before.id ? { ...r, steps: [...r.steps.slice(0, i), step, ...r.steps.slice(i)] } : r))); go(before.id); } }); }),
      button('Test', () => app.startRoutine({ ...current(), steps: [current().steps.find((s) => s.id === step.id)] }, 'routines'), 'outline', { 'aria-label': `Test ${type.name}` })),
      ...Object.entries(type.fields).map(([k, f]) => input(step, k, f)), toggle('End the routine if this fails', step.must, (must) => changeStep(step.id, { must })), trouble, state);
  }

  function drawMain() {
    marks.clear();
    if (importing) return drawImport();
    const r = current(); if (!r) { main.replaceChildren(el('div.r-none', {}, el('h3', {}, 'No Routines Yet'), el('p', {}, 'A routine is a list of steps that run one after another from one line.'))); return; }
    const name = el('input.ct-input', { value: r.name, maxLength: 200, 'aria-label': 'Name', lang: langOf(r.name), oninput: () => change({ name: name.value.trim() || 'Routine' }) });
    const words = el('input.ct-input.k-input', { value: r.phrases.join(', '), id: 'phrases', oninput: () => change({ phrases: words.value.split(',').map((p) => p.trim()).filter(Boolean) }) });
    const add = el('select.ct-input.k-input', { 'aria-label': 'Kind of step' }, Object.entries(TYPES).map(([v, t]) => el('option', { value: v }, t)));
    main.replaceChildren(el('div.r-name', {}, name, button('Start', () => app.startRoutine(current()), '')),
      el('label.ct-field', { for: 'phrases' }, 'Other names for it', words, el('small', {}, 'With commas between them. Any of these starts it in the command bar.')),
      el('ol.steps', { 'aria-label': 'Steps' }, r.steps.map(stepRow)),
      el('div.setting', {}, add, button('Add Step', () => { const s = newStep(add.value, newId()); change({ steps: [...current().steps, s] }); drawMain(); const li = main.querySelector(`[data-step="${s.id}"]`); li.scrollIntoView({ block: 'nearest' }); (li.querySelector('input:not([role=switch]), textarea') ?? li.querySelector('button')).focus(); })),
      el('div.r-end', {}, button('Copy To Share', async () => { await app.copy(exportRoutine(current())); app.notice('Copied. Send the text to someone, and they can import it.'); }),
        button('Delete Routine', () => { const all = app.routines, i = all.findIndex((x) => x.id === r.id), gone = all[i]; app.setRoutines(all.filter((x) => x.id !== r.id)); go(app.routines[Math.max(0, i - 1)]?.id ?? null); app.notice(`${gone.name} deleted.`, { label: 'Undo', run: () => { app.setRoutines([...app.routines.slice(0, i), gone, ...app.routines.slice(i)]); go(gone.id); } }); })));
  }

  function drawImport() {
    const box = el('textarea.ct-input.mono', { rows: 9, 'aria-label': 'Text of the routine' }), note = el('p.trouble', { role: 'status' }); box.spellcheck = false; box.oninput = () => { note.textContent = ''; };
    main.replaceChildren(el('h3', {}, 'Import A Routine'), el('p', {}, 'Paste the text someone sent you. Nothing starts by itself, and every command in it is shown to you before its first run.'), box, note,
      el('div.setting', {}, button('Add It', () => {
        try {
          const got = importRoutines(box.value); app.setRoutines([...app.routines, ...got.map((g) => g.routine)]); go(got[0].routine.id);
          const left = got.reduce((n, g) => n + g.left, 0); if (left) app.notice(`${left} ${left === 1 ? 'step is' : 'steps are'} of a kind this version does not know and ${left === 1 ? 'was' : 'were'} left out.`);
        } catch (e) { note.textContent = e.message; }
      }, ''), button('Cancel', () => go(app.routines[0]?.id ?? null))));
  }

  drawList(); drawMain();
  return {
    title: 'Routines', wide: true,
    node: el('div.routines', {}, list, main, el('datalist', { id: 'apps' }, app.apps.map((a) => el('option', { value: a.name })))),
    /** The state of a tested step, beside it. */
    run(run) { if (run?.routine.id === open) run.routine.steps.forEach((s, i) => marks.get(s.id)?.state({ waiting: '', running: 'Running', done: 'It worked.', failed: `It failed: ${run.knots[i].why}`, skipped: `Skipped: ${run.knots[i].why}` }[run.knots[i].state])); },
  };
}

/**
 * The question before a routine's commands run. Each is shown whole, with what cannot be seen made visible,
 * and Allow works once the end of every one has been on the screen.
 */
export function askSheet(app) {
  const { routine, need, back } = app.ask, one = need.length === 1, leave = () => app.send(back ? { type: 'open', sheet: back } : { type: 'shut' });
  const allow = button('Allow And Start', () => { app.approve(need); leave(); app.startRoutine(routine, back); }, '', { disabled: true }), hint = el('p.hint', { role: 'status' }, 'Scroll to the end to allow it.');
  const shown = need.map(({ text }) => ({ parts: reveal(text), lines: lineCount(text), end: el('p.end') })), odd = (kind, but) => shown.some((c) => c.parts.some((x) => x.kind === kind && !but?.test(x.text)));
  shown.forEach((c, i) => { c.end.textContent = `End of ${one ? 'the command' : `command ${i + 1} of ${need.length}`}, ${c.lines} ${c.lines === 1 ? 'line' : 'lines'}`; });
  let eye = null; const left = new Set(shown.map((c) => c.end));
  return {
    title: `Allow ${one ? 'This Command' : 'These Commands'}?`, first: '[data-first]',
    node: el('div.ask', {}, el('p', {}, el('strong', { lang: langOf(routine.name) }, routine.name), ` wants to run ${one ? 'this' : 'these'} on your Mac. ${one ? 'It' : 'They'} can change or delete files. Allow only what you understand.`),
      odd('mark', /^[↵\n·⇥\t]+$/) && el('p.trouble', {}, 'There are characters in it that cannot normally be seen. They are marked with their number.'), odd('alike') && el('p.trouble', {}, 'Marked letters are Cyrillic or Greek inside an English word. They only look like the usual ones.'),
      shown.map((c, i) => el('div', {}, el('pre.k-text', { 'aria-label': `Command ${i + 1}`, dir: 'ltr' }, c.parts.map((x) => (x.kind ? el(`span.${x.kind}`, {}, x.text) : x.text))), c.end))),
    foot: el('footer', {}, hint, el('div.setting', {}, allow, routine.steps.length > need.length && button('Start Without', () => { leave(); app.startRoutine(routine, back, true); }), button('Cancel', leave, 'outline', { 'data-first': '' }))),
    mounted(root) {
      eye = new IntersectionObserver((seen) => { for (const e of seen) if (e.isIntersecting) left.delete(e.target); if (!left.size) { allow.disabled = false; hint.textContent = 'You are asked again whenever a command changes.'; } }, { root, threshold: 1 });
      for (const n of left) eye.observe(n);
    },
    close: () => eye?.disconnect(),
  };
}

const SAY = { waiting: 'Waiting', running: 'Running', done: 'Done', failed: 'Failed', skipped: 'Skipped' };
/** The rope: one knot for each step of the routine that runs. */
export function rope(app, run) {
  const ends = { running: 'Running', finished: run.knots.some((k) => k.state === 'failed') ? 'Finished, not all of it worked' : 'Finished', stopped: 'Stopped' }[run.at];
  return [el('header', {}, el('h2', { lang: langOf(run.routine.name) }, run.routine.name), el('span.ct-note', { role: 'status' }, ends), run.at === 'running' ? el('button.ct-btn.k-sm.ct-btn--outline', { type: 'button', onclick: () => app.stopRoutine() }, icon('stop'), 'Stop') : iconButton('close', 'Close this', () => app.clearRun())),
    el('ol.rope', {}, run.routine.steps.map((s, i) => { const k = run.knots[i], t = STEPS[s.type].say(s); return el('li', { 'data-state': k.state }, el('span', { lang: langOf(t) }, t), el('span.ct-note', {}, k.why || SAY[k.state])); }))];
}
