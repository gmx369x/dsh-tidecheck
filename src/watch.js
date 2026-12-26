// Finds which project files a task changed.
import { readdir, stat, readFile } from 'node:fs/promises';
import { join } from 'node:path';

export const SKIP = new Set(['node_modules', 'dist', 'build', 'out', 'target', 'vendor', 'coverage', 'venv', '__pycache__', 'AppData']);
const CODE = /\.(js|mjs|cjs|jsx|ts|mts|cts|tsx|vue|svelte|astro|html?|css|scss|less|json|toml|ya?ml|py|rs|go|java|kt|kts|cs|cpp|cc|c|h|hpp|rb|php|swift|dart|lua|sql|sh|ps1|bat)$/i;
const TEST = /(^|\/)(__tests__|tests?|spec)\/|[._-](test|spec)\.\w+$|(^|\/)test_[^/]*\.py$/i;

export const isCode = path => CODE.test(path);
export const isTest = path => isCode(path) && !/\.(json|toml|ya?ml|html?|css)$/i.test(path) && TEST.test(path);

export async function snapshot(root, { maxFiles = 8000, maxMs = 1500, maxText = 300e3 } = {}) {
  const files = new Map(), tests = new Map(), stop = Date.now() + maxMs, queue = [''];
  let seen = 0;
  while (queue.length) {
    const dir = queue.pop();
    let entries;
    try { entries = await readdir(join(root, dir), { withFileTypes: true }); }
    catch (error) { if (dir === '') throw error; continue; }
    const wanted = [];
    for (const e of entries) {
      if (++seen > maxFiles || Date.now() > stop) return { files, tests, complete: false };
      const path = dir ? `${dir}/${e.name}` : e.name;
      if (e.isDirectory()) { if (!e.name.startsWith('.') && !SKIP.has(e.name)) queue.push(path); }
      else if (e.isFile() && isCode(path)) wanted.push(path);
    }
    for (let i = 0; i < wanted.length; i += 32) {
      if (Date.now() > stop) return { files, tests, complete: false };
      await Promise.all(wanted.slice(i, i + 32).map(async path => {
        try {
          const s = await stat(join(root, path));
          files.set(path, `${s.size}:${s.mtimeMs}`);
          if (isTest(path) && s.size <= maxText) tests.set(path, await readFile(join(root, path), 'utf8'));
        } catch {} // removed while we were looking
      }));
    }
  }
  return { files, tests, complete: true };
}

export function diff(a, b) {
  const added = [], changed = [], removed = [];
  for (const [f, sig] of b.files) { if (!a.files.has(f)) added.push(f); else if (a.files.get(f) !== sig) changed.push(f); }
  for (const f of a.files.keys()) if (!b.files.has(f)) removed.push(f);
  return { added: added.sort(), changed: changed.sort(), removed: removed.sort() };
}
