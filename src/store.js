// Small files in TideCheck's own folder. A damaged file counts as empty, so the worst case is being asked again.
import { mkdirSync, readFileSync, writeFileSync, renameSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, resolve } from 'node:path';

const KEEP = 200;
const id = text => createHash('sha256').update(String(text)).digest('hex').slice(0, 32);
const project = path => { const p = resolve(path); return process.platform === 'win32' ? p.toLowerCase() : p; };

export function makeStore(dir) {
  const read = file => {
    try { const v = JSON.parse(readFileSync(join(dir, file), 'utf8')); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; } catch { return {}; }
  };
  const write = (file, value) => {
    const path = join(dir, file);
    mkdirSync(join(path, '..'), { recursive: true });
    writeFileSync(path + '.tmp', JSON.stringify(value)); renameSync(path + '.tmp', path);
  };
  const cardFile = session => `cards/${id(session)}.json`;
  return {
    approve(root, checks) {
      const all = read('approvals.json'), key = project(root);
      all[key] = { ...all[key], ...Object.fromEntries(checks.map(c => [c.id, c.fingerprint])) };
      write('approvals.json', all);
    },
    approved: (root, check) => Object.hasOwn(read('always.json'), project(root)) || read('approvals.json')[project(root)]?.[check.id] === check.fingerprint,
    // Folders where the user chose "Always allow and run".
    always(root, value) {
      const all = read('always.json'), key = project(root);
      if (value) { all[key] = { folder: resolve(root), at: value }; write('always.json', all); }
      return Object.values(all).filter(v => typeof v?.folder === 'string');
    },
    // From now on TideCheck asks again here, also about what was allowed one by one.
    askAgain(root) { for (const file of ['always.json', 'approvals.json']) { const all = read(file), key = project(root); if (Object.hasOwn(all, key)) { delete all[key]; write(file, all); } } },
    // The last failure of each check, to recognise a problem that is older than this task.
    last: root => read('last.json')[project(root)] ?? {},
    remember(root, results) {
      const all = read('last.json'), key = project(root);
      all[key] = { ...all[key], ...Object.fromEntries(results.filter(r => ['passed', 'failed'].includes(r.status)).map(r => [r.id, r.status === 'failed' ? id(r.signature) : ''])) };
      write('last.json', all);
    },
    same: (saved, result) => !!saved && saved === id(result.signature),
    card(session, turn, value) {
      const all = read(cardFile(session)); all[turn] = value;
      for (const old of Object.keys(all).map(Number).sort((a, b) => a - b).slice(0, -KEEP)) delete all[old];
      write(cardFile(session), all);
    },
    // After a rewind the app uses turn numbers again: old results from there on must go.
    dropFrom(session, turn) {
      const all = read(cardFile(session)), old = Object.keys(all).filter(k => Number(k) >= turn);
      if (old.length) { for (const k of old) delete all[k]; write(cardFile(session), all); }
    },
    cards: session => read(cardFile(session)),
    // The points of the current task of a chat.
    points(session, value) {
      const file = `points/${id(session)}.json`;
      if (value !== undefined) write(file, value ?? {});
      const v = value === undefined ? read(file) : value; return Array.isArray(v?.points) ? v : undefined;
    },
    // Page tests of a project, by page. `mine` marks those that the user has not accepted yet.
    pages(root, file, tests) {
      const all = read('pages.json'), key = project(root), now = Object.hasOwn(all, key) ? all[key] : {};
      if (file !== undefined) { const next = { ...now, [file]: tests }; if (!tests?.length) delete next[file]; all[key] = next; write('pages.json', all); return next; }
      return now;
    },
    // What the page tests of the last tasks really cost, in dollars.
    pageCosts(value) { const all = read('page-costs.json'), list = (Array.isArray(all.list) ? all.list : []).filter(Number.isFinite); if (value === undefined) return list; const next = [...list, value].slice(-5); write('page-costs.json', { list: next }); return next; },
    // Mistakes that a check found and DeepSeek fixed. TideMind reads this file to suggest lessons.
    fixed(value) { const list = read('fixed.json').list; write('fixed.json', { list: [...(Array.isArray(list) ? list : []), value].slice(-50) }); },
    // Tests that DeepSeek wrote because a project had none. They stay marked until the user accepts them.
    starters(root, value) {
      const all = read('starters.json'), key = project(root), v = Object.hasOwn(all, key) ? all[key] : undefined;
      const now = { files: Array.isArray(v?.files) ? v.files : [], never: Array.isArray(v?.never) ? v.never : [], tried: v?.tried };
      if (value === undefined) return now;
      all[key] = { ...now, ...value }; write('starters.json', all); return all[key];
    },
  };
}
