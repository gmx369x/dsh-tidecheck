// A small, private copy of a project, so that experiments never touch the real files.
import { cp, mkdtemp, readdir, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { SKIP } from './watch.js';

// The files worth copying, or undefined when the project is too large.
export async function listFiles(root, { maxFiles = 500, maxBytes = 20e6 } = {}) {
  let files = 0, bytes = 0; const queue = [''], keep = new Set();
  while (queue.length) {
    const dir = queue.pop();
    for (const e of await readdir(join(root, dir), { withFileTypes: true })) {
      const path = dir ? `${dir}/${e.name}` : e.name;
      if (e.isDirectory()) { if (!e.name.startsWith('.') && !SKIP.has(e.name)) queue.push(path); }
      // Hidden files stay out: they are often where keys are kept.
      else if (e.isFile() && !e.name.startsWith('.')) { bytes += (await stat(join(root, path))).size; if (++files > maxFiles || bytes > maxBytes) return undefined; keep.add(path); }
    }
  }
  return keep;
}
export async function makeCopy(root, files, name, temp = tmpdir()) {
  const at = await mkdtemp(join(temp, `tidecheck-${name}-`));
  try { for (const f of files) await cp(join(root, f), join(at, f)); } catch (error) { await dropCopy(at); throw error; }
  return at;
}
export const dropCopy = at => rm(at, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }).catch(() => {});
