// Finds the project's own checks. It never invents a command from file contents: commands come from the fixed lists below.
import { readFile, readdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { join, posix } from 'node:path';
import { isTest, SKIP } from './watch.js';

const SCRIPTS = [['test', 'Tests', ['test']], ['lint', 'Code style', ['lint']], ['types', 'Types', ['typecheck', 'type-check', 'check-types']], ['build', 'Build', ['build']]];
const MAX_FOLDERS = 5;
const TESTS = /^(tests?|__tests__|spec)$/i, SAMPLES = /^(fixtures?|testdata|data|samples?|examples?)$/i, PYTHON = /^(test_.*|.*_test)\.py$/i;
const PROJECT = ['package.json', 'pyproject.toml', 'setup.py', 'pytest.ini', 'Cargo.toml', 'go.mod'];
// cmd.exe hands * over as it is, a Unix shell would replace it.
const ENDS_IN_TEST = process.platform === 'win32' ? '*_test.py' : '"*_test.py"';

const read = (at, file) => readFile(join(at, file), 'utf8').catch(() => undefined);
const hash = parts => createHash('sha256').update(JSON.stringify(parts)).digest('hex');
async function list(at) {
  try {
    const all = (await readdir(at, { withFileTypes: true })).sort((a, b) => a.name < b.name ? -1 : 1);
    return { files: all.filter(e => !e.isDirectory()).map(e => e.name), dirs: all.filter(e => e.isDirectory() && !e.name.startsWith('.') && !SKIP.has(e.name)).map(e => e.name) };
  } catch { return undefined; }
}

async function packageChecks(at, names) {
  let scripts;
  try { scripts = JSON.parse(await read(at, 'package.json') ?? '{}').scripts; } catch { return []; }
  if (!scripts || typeof scripts !== 'object') return [];
  const tool = names.includes('pnpm-lock.yaml') ? 'pnpm' : names.includes('yarn.lock') ? 'yarn' : 'npm';
  // Files that a script starts are part of what the user approves. Test files are not: they change all the time.
  const behind = [];
  for (const word of new Set(Object.values(scripts).filter(s => typeof s === 'string').join(' ').split(/[\s"'`;&|()=]+/))) {
    if (!/^[\w@./\\-]+\.(js|mjs|cjs|ts|mts|sh|ps1|bat|cmd|py)$/i.test(word) || word.includes('..') || isTest(word)) continue;
    const text = await read(at, word);
    if (text !== undefined) behind.push([word, text]);
  }
  const found = [];
  for (const [id, label, keys] of SCRIPTS) {
    const key = keys.find(k => typeof scripts[k] === 'string' && scripts[k].trim());
    if (!key || /no test specified/i.test(scripts[key])) continue;
    found.push({ id, label, command: key === 'test' ? `${tool} test` : `${tool} run ${key}`, detail: scripts[key], parts: [scripts, behind] });
  }
  return found;
}

// Python's own test tool only looks into packages, so each file also gets the folder where the search must start.
async function pythonTests(at, top) {
  const found = [], queue = [{ dir: '', start: '', free: false, depth: 0 }];
  let conftest = false;
  for (let seen = 0; queue.length && seen < 200; seen++) {
    const { dir, start, free, depth } = queue.shift(), here = dir ? await list(join(at, dir)) : top;
    if (!here) continue;
    const inPackage = !!dir && here.files.includes('__init__.py');
    if (dir && !inPackage && !free) continue;
    const from = inPackage ? start : dir;
    conftest ||= here.files.includes('conftest.py');
    for (const name of here.files) if (PYTHON.test(name)) found.push({ name, start: from, file: posix.join(dir, name) });
    if (depth < 5) for (const d of here.dirs) if (!SAMPLES.test(d)) queue.push({ dir: posix.join(dir, d), start: from, free: free || TESTS.test(d), depth: depth + 1 });
  }
  return { found, conftest };
}

async function pythonCommands(at, top) {
  const pytest = ['python -m pytest -q'], { found, conftest } = await pythonTests(at, top);
  if (top.files.includes('pytest.ini')) return pytest;
  if (!found.length) return [];
  if (conftest) return pytest;
  for (const [file, mark] of [['pyproject.toml', '[tool.pytest'], ['setup.cfg', '[tool:pytest]'], ['tox.ini', '[pytest]']]) {
    if (top.files.includes(file) && (await read(at, file))?.includes(mark)) return pytest;
  }
  for (const t of found.slice(0, 60)) {
    const text = await read(at, t.file) ?? '';
    if (!/\bunittest\b/.test(text) || !/TestCase\b/.test(text) || /^\s*(import|from) pytest\b/m.test(text) || /^(async )?def test_/m.test(text)) return pytest;
  }
  // A folder name becomes part of the command, so only plain names are used.
  if (found.some(t => !/^[\w./-]*$/.test(t.start))) return pytest;
  const commands = new Set(found.map(t => {
    const options = (t.start && ` -s ${t.start}`) + (/^test_/i.test(t.name) ? '' : ` -p ${ENDS_IN_TEST}`);
    return 'python -m unittest' + (options && ` discover${options}`);
  }));
  return commands.size > 4 ? pytest : [...commands];
}

async function checksIn(root, folder, here) {
  const at = join(root, folder), found = here.files.includes('package.json') ? await packageChecks(at, here.files) : [];
  const add = (label, command) => found.push({ id: found.some(c => c.id === 'test') ? `test:${command}` : 'test', label, command, detail: command, parts: [] });
  for (const command of await pythonCommands(at, here)) add('Python tests', command);
  if (here.files.includes('Cargo.toml')) add('Rust tests', 'cargo test');
  if (here.files.includes('go.mod')) add('Go tests', 'go test ./...');
  return found.map(({ parts, ...c }) => ({
    ...c, folder, kind: c.label, id: folder ? `${c.id}@${folder}` : c.id, label: folder ? `${c.label} (${folder})` : c.label,
    fingerprint: hash([c.command, ...parts, ...(folder ? [{ folder }] : [])]),
  }));
}

const inside = f => typeof f === 'string' && f !== '' && !/^[\\/]|[\\:]/.test(f) && !f.split('/').some(p => p === '..' || p === '.' || p === '');

// The main folder always counts, then `folders`, then the project around each changed file.
// Without changed files it looks through the subfolders when nothing else was found. `more` counts folders over the limit.
export async function findChecks(root, { touched, folders = [] } = {}) {
  const found = [], known = new Map();
  let used = 0;
  const visit = async folder => {
    if (known.has(folder)) return known.get(folder);
    const here = await list(join(root, folder));
    let checks = [];
    // Anything in a tests folder, or in a Python package, belongs to the project around it.
    const part = folder && here && (folder.split('/').some(p => TESTS.test(p)) || here.files.includes('__init__.py')) && !here.files.some(f => PROJECT.includes(f));
    if (here && !part) checks = await checksIn(root, folder, here);
    if (checks.length) { if (used < MAX_FOLDERS) { used++; found.push(...checks); } else found.more = (found.more ?? 0) + 1; }
    known.set(folder, checks.length > 0); return checks.length > 0;
  };
  await visit('');
  for (const f of folders.filter(inside)) await visit(f);
  for (const file of (touched ?? []).filter(inside)) {
    for (let f = posix.dirname(file); f !== '.'; f = posix.dirname(f)) if (await visit(f)) break;
  }
  if (!touched && !found.length) {
    const queue = [{ dir: '', depth: 0 }];
    for (let seen = 0; queue.length && seen < 300; seen++) {
      const { dir, depth } = queue.shift();
      if (dir && await visit(dir)) continue;
      if (depth < 3) for (const d of (await list(join(root, dir)))?.dirs ?? []) queue.push({ dir: posix.join(dir, d), depth: depth + 1 });
    }
  }
  return found;
}
