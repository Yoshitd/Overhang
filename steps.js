// The kinds of step a routine can have. One registry: what it asks for, whether it is filled in, what needs a yes, and what it does.
import { abs, jxa, run } from './kit.js';
import { addPage, ROOT } from './pages.js';
import { APPLE, JXA } from './mac.js';

export class Skip extends Error {}

/** The only files that open without a question: plain documents, pictures, sound and film. A folder or anything else could be a program. */
const DOCUMENTS = new Set('pdf txt md rtf csv tsv docx xlsx pptx pages numbers key odt ods odp epub png jpg jpeg gif heic webp tif tiff mp3 m4a wav aiff flac mp4 mov m4v mkv avi srt'.split(' '));
export const LONGEST = 20_000;
/** What a path really leads to: {path, plain}, or null when nothing is there. Decided on the real path, after links, dots and double slashes. */
async function whatIs(desk, path) {
  let real, stat;
  try { real = await desk.d.fs.realpath(abs(desk, path.trim())); real = `/${real.split('/').filter((x) => x && x !== '.').join('/')}`; stat = await desk.d.fs.stat(real); }
  catch (e) { if (/^ENO(ENT|TDIR)/.test(e.message)) return null; throw e; }
  const plain = stat.isDirectory ? real === abs(desk, ROOT) : DOCUMENTS.has(/[^/]\.([^./]+)$/.exec(real)?.[1].toLowerCase());
  return { path: real, plain };
}

const need = (ok, say) => (ok ? '' : say);
/** A name that a program gets as one of its words: trimmed, on one line, and never an option. */
const word = (s) => { const t = s.trim(); return t && !t.startsWith('-') && !/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(t); };
const appName = (s) => need(word(s) && !/[/\\:]/.test(s) && s.trim().length <= 100, 'Type the name of an app, as in Applications.');
async function done(promise, explain = {}) {
  const r = await promise;
  if (r.code === 0) return r;
  const err = r.err.trim();
  if (/-1743|not authori[sz]ed to send apple events/i.test(err)) throw new Error('macOS did not allow it. Turn it on in System Settings, Privacy & Security, Automation.');
  for (const [pattern, say] of Object.entries(explain)) if (new RegExp(pattern, 'i').test(err)) throw new Error(say);
  throw new Error(err.split('\n').at(-1).slice(0, 300) || (r.code === null ? 'It was stopped.' : `It ended with code ${r.code}.`));
}
const script = (x, name, ...args) => run(x.desk, 'osascript', ['-e', APPLE[name], '--', ...args]);

/**
 * @typedef {{desk:object, apps:{name:string,path:string}[], kept:string[], yes:string|null, timer:(minutes:number, name:string)=>void, sleep:(ms:number)=>Promise<void>}} Ctx
 *   desk: one whose programs end when the routine is stopped. yes: the text allowed for this step. kept: what this run opened, for "hide other apps".
 * fields: {key: {label, start (its type is the field's type), options?, hint?, long?, lo?, hi?}}
 * check(step): '' or what is missing. ask(step, desk): resolves the text that needs a yes, or null. say(step): one line for lists. run(ctx, step): resolves, or throws why not.
 */
export const STEPS = {
  openApp: {
    name: 'Open App', fields: { app: { label: 'App', start: '', apps: true }, ifThere: { label: 'Skip it when the app is not installed', start: false } },
    check: (s) => appName(s.app), say: (s) => `Open ${s.app || 'an app'}`,
    async run(x, s) {
      const found = x.apps.find((a) => a.name.toLowerCase() === s.app.trim().toLowerCase());
      if (!found && s.ifThere) throw new Skip(`${s.app} is not installed.`);
      await done(run(x.desk, 'open', found ? [found.path] : ['-a', s.app.trim()]), { 'unable to find application': `${s.app} is not installed on this Mac.` });
      x.kept.push(found?.name ?? s.app.trim());
    },
  },
  quitApp: {
    name: 'Quit App', fields: { app: { label: 'App', start: '', apps: true } },
    check: (s) => appName(s.app), say: (s) => `Quit ${s.app || 'an app'}`,
    async run(x, s) {
      const r = await done(script(x, 'quit', s.app.trim()), { '-1712|timed out': `${s.app} is still open. It may be asking what to do with your work.`, '-128': `${s.app} stayed open.`, '-1728|can.t get application': `There is no app called ${s.app}.` });
      if (/not running/.test(r.out)) throw new Skip(`${s.app} was not open.`);
    },
  },
  hideOthers: {
    name: 'Hide Other Apps', fields: {}, check: () => '', say: () => 'Hide the other apps',
    run: (x) => jxa(x.desk, JXA.hideOthers, ['Overhang', ...x.kept]),
  },
  link: {
    name: 'Open Link', fields: { url: { label: 'Address', start: '', hint: 'Starts with https://' } },
    check: (s) => need(/^https:\/\/[^\s/]+\.[^\s]+$/i.test(s.url) && URL.canParse(s.url), 'Type an address that starts with https://'), say: (s) => { const u = s.url.replace(/^https:\/\/(www\.)?/, ''); return `Open ${u.length > 30 ? `${u.slice(0, 29)}…` : u || 'a link'}`; },
    async run(x, s) { const { href } = new URL(s.url); await done(run(x.desk, 'open', [href])); x.kept.push(href); },
  },
  file: {
    name: 'Open File Or Folder', fields: { path: { label: 'Path', start: '', hint: 'As ~/Documents/plan.pdf. A folder ends with /' } },
    check: (s) => need(/^~?\//.test(s.path.trim()) && word(s.path), 'Type a path that starts with ~/ or /'), say: (s) => `Open ${s.path || 'a file'}`,
    async ask(s, desk) { const f = await whatIs(desk, s.path); return f && !f.plain ? `open ${f.path}` : null; },
    async run(x, s) {
      const f = await whatIs(x.desk, s.path); if (!f) throw new Error(`There is nothing at ${s.path}.`);
      if (!f.plain && x.yes !== `open ${f.path}`) throw new Skip('It changed since you allowed it.');
      await done(run(x.desk, 'open', [f.path]));
      x.kept.push(`file://${f.path.split('/').map(encodeURIComponent).join('/')}`);
    },
  },
  timer: {
    name: 'Start Timer', fields: { minutes: { label: 'Minutes', start: 25, lo: 0.1, hi: 1440 }, name: { label: 'Name', start: '' } },
    check: (s) => need(s.minutes >= 0.1 && s.minutes <= 1440, 'Between 0.1 and 1440 minutes.'), say: (s) => `Timer, ${s.minutes} min${s.name ? `, ${s.name}` : ''}`,
    async run(x, s) { x.timer(s.minutes, s.name); },
  },
  volume: {
    name: 'Set Volume', fields: { level: { label: 'Volume, 0 to 100', start: 30, lo: 0, hi: 100 } },
    check: (s) => need(s.level >= 0 && s.level <= 100, 'Between 0 and 100.'), say: (s) => `Volume ${s.level}`,
    run: (x, s) => done(script(x, 'volume', String(Math.round(s.level)))),
  },
  appearance: {
    name: 'Light Or Dark Mode', fields: { mode: { label: 'Mode', start: 'dark', options: { dark: 'Dark', light: 'Light' } } },
    check: () => '', say: (s) => (s.mode === 'dark' ? 'Dark mode' : 'Light mode'), run: (x, s) => done(script(x, 'appearance', s.mode)),
  },
  shortcut: {
    name: 'Run A Shortcut', fields: { shortcut: { label: 'Name in the Shortcuts app', start: '' } },
    check: (s) => need(word(s.shortcut), 'Type the name of a shortcut.'), say: (s) => `Shortcut ${s.shortcut}`,
    run: (x, s) => done(run(x.desk, 'shortcuts', ['run', '--', s.shortcut.trim()], { input: '' }), { "couldn.t find|not find": `There is no shortcut called ${s.shortcut}.` }),
  },
  say: {
    name: 'Say Aloud', fields: { text: { label: 'Words', start: '', long: true } },
    check: (s) => need(s.text.trim(), 'Type what to say.'), say: (s) => `Say "${s.text.slice(0, 40)}"`,
    async run(x, s) { // the words go in through stdin, so none of them can be an option
      if (/[а-я]/i.test(s.text) && (await run(x.desk, 'say', ['-v', 'Daria'], { input: s.text })).code === 0) return;
      await done(run(x.desk, 'say', [], { input: s.text }));
    },
  },
  note: {
    name: 'Note To Ledge', fields: { title: { label: 'Title', start: '' }, text: { label: 'Text', start: '', long: true } },
    check: (s) => need(s.title.trim() || s.text.trim(), 'Type a title or some text.'), say: (s) => `Note "${(s.title || s.text).slice(0, 40)}"`,
    async run(x, s) { await addPage(x.desk, { kind: 'page', title: s.title.trim() || s.text.trim().slice(0, 60), body: s.text }); },
  },
  wait: {
    name: 'Wait', fields: { seconds: { label: 'Seconds', start: 5, lo: 0, hi: 3600 } },
    check: (s) => need(s.seconds >= 0 && s.seconds <= 3600, 'Between 0 and 3600 seconds.'), say: (s) => `Wait ${s.seconds} s`, run: (x, s) => x.sleep(s.seconds * 1000),
  },
  shell: {
    name: 'Terminal Command', fields: { command: { label: 'Command', start: '', long: true, mono: true, hint: 'Runs in zsh. You see it once more and allow it before its first run, and again after a change.' } },
    check: (s) => need(s.command.trim(), 'Type a command.'), say: (s) => { const all = s.command.trim().split('\n'); return `${all[0].slice(0, 80)}${all.length > 1 ? `, and ${all.length - 1} more ${all.length === 2 ? 'line' : 'lines'}` : ''}` || 'Terminal command'; }, ask: async (s) => s.command,
    run: (x, s) => done(run(x.desk, '/bin/zsh', ['-lc', s.command], { input: '' })),
  },
};

/** '' or why a step cannot run: too long, or what is missing. */
export const problem = (s) => (Object.values(s).some((v) => typeof v === 'string' && v.length > LONGEST) ? `This is too long. ${LONGEST} characters is the most.` : STEPS[s.type].check(s));
/** The text of a step that needs a yes, or null. */
export const asks = async (step, desk) => (problem(step) ? null : await STEPS[step.type].ask?.(step, desk) ?? null);
/** The steps of a routine that still need a yes: [{step, text}]. A changed text needs a new one. */
export async function unapproved(routine, approvals, desk) {
  const all = await Promise.all(routine.steps.map(async (step) => ({ step, text: await asks(step, desk).catch(() => null) }))); // a file that cannot be looked at: the runner asks again and says why
  return all.filter(({ step, text }) => text !== null && approvals[step.id] !== text);
}
export const newStep = (type, id) => ({ id, type, must: false, ...Object.fromEntries(Object.entries(STEPS[type].fields).map(([k, f]) => [k, f.start])) });
