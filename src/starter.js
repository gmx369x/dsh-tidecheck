// Starter tests: asks DeepSeek for a few tests where a project has none, and finds out whether they notice anything.
import { cp, mkdtemp, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, extname, basename } from 'node:path';
import { isTest, SKIP } from './watch.js';
import { TOOL } from './goals.js';

const NOT_CODE = /(^|\/)(setup|conftest|__init__|__main__)\.py$|\.config\.\w+$|(^|\/)\.[^/]*$/i;

export function kindOf(touched, checks) {
  if (checks.some(c => /^test\b/.test(c.id))) return undefined;
  const code = touched.filter(f => !isTest(f) && !NOT_CODE.test(f)), js = code.filter(f => /\.(mjs|cjs|js)$/i.test(f)), py = code.filter(f => /\.py$/i.test(f));
  // A script inside a plain web page needs a browser, which these small tests do not have.
  const page = touched.some(f => /\.html?$/i.test(f)) && !touched.some(f => basename(f) === 'package.json');
  if (js.length && !page) return { kind: 'node', sources: js };
  return py.length ? { kind: 'python', sources: py } : undefined;
}

// One folder often holds several projects. A changed file belongs to its top folder, unless that is a usual part of one project.
const PART = /^(src|lib|libs|app|apps|bin|scripts|server|client|public|packages|tests?|__tests__|spec|utils|components)$/i;
export const baseOf = file => { const [top, ...rest] = file.split('/'); return rest.length && !PART.test(top) ? top : ''; };
export const inBase = (base, file) => baseOf(file) === base;

export function request({ kind, sources }, points) {
  return [
    'This project has no tests, and the user agreed that you write a few. Write 2 to 4 small tests for the code you just changed: ' + sources.slice(0, 8).join(', ') + '.',
    ...(points.length ? ['Test what the user asked for:', ...points.map((p, i) => `${i + 1}. ${p.text}`)] : ['Test what the user asked for.']),
    'Each test must compare a real result with the expected one, so that it fails when the code does nothing or is wrong. Include one unusual or wrong input.',
    kind === 'node' ? 'Use only node:test and node:assert, in a file that ends in .test.js next to the code. If package.json has no test script, add "test": "node --test". Create a small package.json if there is none.'
      : 'Use only Python\'s built-in unittest, in a file named test_<name>.py next to the code, with classes that extend unittest.TestCase.',
    'If a test shows a mistake in the code, fix the code, not the test. Do not install anything.',
    `Then call ${TOOL} with the same point texts and the exact name of the test for each, if you set points before. Finish with one short sentence.`,
  ].join('\n');
}
export const stronger = (noticed, total) => `TideCheck ran your new tests against an empty version of the code. Only ${noticed} of ${total} noticed. The others would pass even if the code did nothing. Make them compare real results with expected values. Do not change the code only to satisfy a test.`;

const ID = /^[A-Za-z_$][\w$]*$/;
// An empty stand-in with the same names, or undefined when the names cannot be known.
export function stub(file, text) {
  if (extname(file).toLowerCase() === '.py') return 'def _nothing(*a, **k):\n    return None\n\ndef __getattr__(name):\n    if name.startswith("__"):\n        raise AttributeError(name)\n    return _nothing\n';
  const bare = text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, ''), names = new Set();
  if (!/\.cjs$/i.test(file) && (/\.mjs$/i.test(file) || /^\s*(import|export)\b/m.test(bare))) {
    if (/^\s*export\s*\*/m.test(bare)) return undefined;
    for (const m of bare.matchAll(/^\s*export\s+(?:async\s+)?(?:function\s*\*?|class|const|let|var)\s+([\w$]+)/gm)) names.add(m[1]);
    for (const m of bare.matchAll(/^\s*export\s*\{([^}]*)\}/gm)) for (const part of m[1].split(',')) { const n = part.trim().split(/\s+as\s+/).at(-1); if (n) names.add(n); }
    const all = [...names]; if (all.some(n => !ID.test(n))) return undefined;
    const main = names.delete('default') || /^\s*export\s+default\b/m.test(bare);
    return [...names].map((n, i) => `const e${i} = function () {}; export { e${i} as ${n} };\n`).join('') + (main ? 'export default function () {}\n' : '') + 'export {};\n';
  }
  for (const m of bare.matchAll(/\bexports\.([\w$]+)\s*=/g)) names.add(m[1]);
  const object = bare.match(/\bmodule\.exports\s*=\s*\{([^}]*)\}/);
  if (object) for (const part of object[1].split(',')) { const n = part.trim().split(/[:(\s]/)[0]; if (n) names.add(n); }
  else if (/\bmodule\.exports\s*=/.test(bare)) return 'module.exports = function () {};\n' + [...names].filter(n => ID.test(n)).map(n => `module.exports.${n} = function () {};\n`).join('');
  return [...names].every(n => ID.test(n)) ? [...names].map(n => `exports.${n} = function () {};\n`).join('') : undefined;
}

const count = (summary, word) => Number(summary.match(new RegExp(`(\\d+) ${word}`))?.[1] ?? 0);
const LOST = /does not provide an export|ERR_MODULE_NOT_FOUND|MODULE_NOT_FOUND|ModuleNotFoundError|ImportError|ERR_REQUIRE|SyntaxError/;

// Runs the tests in a copy, first as they are and then with the code emptied. Good tests fail the second time.
export async function hollow({ root, sources, checks, run, temp = tmpdir(), maxFiles = 500, maxBytes = 20e6 }) {
  const unknown = { state: 'unknown' }, tests = checks.filter(c => /^test\b/.test(c.id)); let copy;
  if (!tests.length || !sources.length) return unknown;
  try {
    let files = 0, bytes = 0; const queue = [''], keep = new Set();
    while (queue.length) {
      const dir = queue.pop();
      for (const e of await readdir(join(root, dir), { withFileTypes: true })) {
        const path = dir ? `${dir}/${e.name}` : e.name;
        if (e.isDirectory()) { if (!e.name.startsWith('.') && !SKIP.has(e.name)) queue.push(path); }
        // Hidden files stay out: they are often where keys are kept.
        else if (e.isFile() && !e.name.startsWith('.')) { bytes += (await stat(join(root, path))).size; if (++files > maxFiles || bytes > maxBytes) return unknown; keep.add(path); }
      }
    }
    const stubs = [];
    for (const f of sources) { if (!keep.has(f)) continue; const s = stub(f, await readFile(join(root, f), 'utf8')); if (s === undefined) return unknown; stubs.push([f, s]); }
    if (!stubs.length) return unknown;
    copy = await mkdtemp(join(temp, 'tidecheck-hollow-'));
    for (const f of keep) await cp(join(root, f), join(copy, f));
    const all = async () => { const r = []; for (const k of tests) r.push(await run(k, join(copy, k.folder))); return r; };
    const real = await all(), total = real.reduce((n, r) => n + count(r.summary, 'passed'), 0);
    if (!total || real.some(r => r.status !== 'passed')) return unknown; // for example, the project needs its packages
    for (const [f, s] of stubs) await writeFile(join(copy, f), s);
    const empty = await all();
    if (empty.some(r => !['passed', 'failed'].includes(r.status) || LOST.test(r.output))) return unknown;
    const noticed = Math.max(0, total - empty.reduce((n, r) => n + count(r.summary, 'passed'), 0));
    return { state: noticed * 2 < total ? 'weak' : 'strong', noticed, total };
  } catch { return unknown; }
  finally { if (copy) await rm(copy, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }).catch(() => {}); }
}
