// Unfinished work in the Git projects of a few folders: what is not committed, what is not pushed. It reads, and writes nothing in any project.
import { abs, run } from './kit.js';
import { limited, pooled } from './programs.js';
import { parseStatus, startsPrograms } from './readings.js';

const MOST_PLACES = 300;
export const MOST_PROJECTS = 60;

/**
 * A project that came from somewhere else has its own Git settings, and those can name programs to start. startsPrograms() has read .git/config, and this holds Git to exactly that file:
 * without --git-dir a broken .git makes it search on, in the project itself and above it, and without GIT_COMMON_DIR the file .git/commondir can send it to other settings.
 * No hooks, no file watcher, no connection. No Git LFS either: it would write into the project.
 */
const QUIET = ['--no-optional-locks', ...['core.fsmonitor=false', 'core.hooksPath=/dev/null', 'filter.lfs.clean=', 'filter.lfs.process=', 'filter.lfs.required=false'].flatMap((c) => ['-c', c])];
const ENV = { GIT_COMMON_DIR: '.git', GIT_NO_LAZY_FETCH: '1', GIT_ALLOW_PROTOCOL: 'none', GIT_TERMINAL_PROMPT: '0' };
async function status(desk, dir) {
  const got = await run(desk, 'git', [...QUIET, '-C', dir, '--git-dir=.git', '--work-tree=.', 'status', '--porcelain=v2', '--branch', '--no-renames', '--ignore-submodules=all'], { env: ENV });
  return got.code === 0 ? parseStatus(got.out) : null;
}

/** The text of .git/config, or null where there is no project. Only an ordinary file is opened: a pipe by that name would never end. */
async function config(desk, dir) {
  try { const file = `${dir}/.git/config`; return (await desk.d.fs.stat(file)).isFile ? await desk.d.fs.readFile(file, 'utf8') : null; } catch { return null; }
}

/** What each project is called: its folder, with the one above it where two have the same name. */
export function names(dirs) {
  const last = (d, n) => d.split('/').slice(-n).join('/'), count = Map.groupBy(dirs, (d) => last(d, 1).toLowerCase());
  return new Map(dirs.map((d) => [d, last(d, count.get(last(d, 1).toLowerCase()).length > 1 ? 2 : 1)]));
}

/**
 * @typedef {{open:{name:string, changes:number, ahead:number}[], looked:number, skipped:number, silent:number, unread:string[], more:boolean}} Work
 * open: the projects with something left to do, most changes first. looked: how many Git told us about. skipped: their settings could start a program. silent: Git gave no answer.
 * unread: folders that could not be read. more: there were more than we look at.
 * @returns {Promise<Work>}
 */
export async function readWork(whole, folders, signal) {
  const unread = [], found = await pooled(folders, 10, (folder) => limited(whole, 20_000, signal, async (desk) => { // macOS may be asking the person about this folder
    const top = abs(desk, folder), inside = await desk.d.fs.readdir(top);
    return [top, ...inside.filter((x) => x.isDirectory && !x.name.startsWith('.')).map((x) => `${top}/${x.name}`).sort()];
  }).catch(() => { unread.push(folder); return []; }));
  const places = [...Map.groupBy(found.flat(), (d) => d.toLowerCase()).values()].map(([d]) => d); // one project can be in two of the folders
  const configs = await pooled(places.slice(0, MOST_PLACES), 20, (dir) => limited(whole, 5000, signal, (desk) => config(desk, dir)).then((text) => ({ dir, text }), () => ({ dir, text: null })));
  const all = configs.filter((x) => x.text !== null), projects = all.slice(0, MOST_PROJECTS), safe = projects.filter((x) => !startsPrograms(x.text)).map((x) => x.dir), called = names(projects.map((x) => x.dir));
  const got = await pooled(safe, 4, (dir) => limited(whole, 15_000, signal, (desk) => status(desk, dir)).catch(() => null)); // 4 at a time: everything Overhang runs shares 32 places
  const told = safe.map((dir, i) => got[i] && { name: called.get(dir), ...got[i] }).filter(Boolean);
  return {
    open: told.filter((p) => p.changes || p.ahead).sort((a, b) => b.changes - a.changes || b.ahead - a.ahead || a.name.localeCompare(b.name)),
    looked: told.length, skipped: projects.length - safe.length, silent: safe.length - told.length, unread, more: places.length > MOST_PLACES || all.length > MOST_PROJECTS,
  };
}
