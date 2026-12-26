// Remembers the task that is open, so that work cut off by a crash or a restart can be found again.
import { mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { hide } from './health.js';

const DID = { write: 'Wrote', edit: 'Changed', apply_patch: 'Changed files', read: 'Read' };
// What a finished step did, in a few words.
export function describe(tool, args) {
  let a = args; if (typeof a === 'string') { try { a = JSON.parse(a); } catch { a = {}; } }
  a = a && typeof a === 'object' ? a : {};
  const file = [a.file_path, a.path].find(v => typeof v === 'string')?.split(/[\\/]/).filter(Boolean).at(-1);
  if (DID[tool]) return file ? `${DID[tool]} ${file}` : DID[tool] + (tool === 'apply_patch' ? '' : ' a file');
  const text = tool === 'run_code' ? a.description : a.command;
  return typeof text === 'string' && text.trim() ? `Ran "${hide(text).trim().split("\n")[0].slice(0, 120)}"` : `Used ${tool}`;
}

export function makeWork({ dir, run, now = Date.now }) {
  const home = join(dir, 'open'), path = s => join(home, createHash('sha256').update(String(s)).digest('hex').slice(0, 32) + '.json');
  const read = s => { try { const v = JSON.parse(readFileSync(path(s), 'utf8')); return Number.isInteger(v?.turn) ? v : undefined; } catch { return undefined; } };
  const write = (s, v) => { mkdirSync(home, { recursive: true }); writeFileSync(path(s), JSON.stringify(v)); };
  try { for (const f of readdirSync(home)) if (now() - statSync(join(home, f)).mtimeMs > 30 * 86400e3) rmSync(join(home, f)); } catch {}
  return {
    open: (s, turn) => { const old = read(s); if (old?.run !== run || old.turn !== turn) write(s, { run, turn, at: now() }); },
    step: (s, last) => { const old = read(s); if (old?.run === run) write(s, { ...old, last: String(last).slice(0, 200), at: now() }); },
    close: s => { if (read(s)?.run === run) rmSync(path(s), { force: true }); },
    cut: s => { const v = read(s); return v && v.run !== run ? { turn: v.turn, last: v.last, at: v.at } : undefined; },
  };
}
