// Starter tests: asks DeepSeek for a few tests where a project has none, and finds out whether they notice anything.
import { readFile, writeFile } from 'node:fs/promises';
import { join, extname, basename } from 'node:path';
import { isTest } from './watch.js';
import { listFiles, makeCopy, dropCopy } from './copy.js';
import { cases } from './situations.js';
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

export function request({ kind, sources }, points, topics = []) {
  return [
    'This project has no tests, and the user agreed that you write a few. Write 3 to 8 small tests for the code you just changed: ' + sources.slice(0, 8).join(', ') + '.',
    ...(points.length ? ['Test what the user asked for:', ...points.map((p, i) => `${i + 1}. ${p.text}`)] : ['Test what the user asked for.']),
    'Each test must compare a real result with the expected one, so that it fails when the code does nothing or is wrong. Try every limit in the code from both sides, exactly at the limit and just beside it, and include wrong input.',
    ...(topics.length ? ['Also test these cases from real life where they fit this code:', ...cases(topics).map(c => `- ${c}`)] : []),
    kind === 'node' ? 'Use only node:test and node:assert, in a file that ends in .test.js next to the code. If package.json has no test script, add "test": "node --test". Create a small package.json if there is none.'
      : 'Use only Python\'s built-in unittest, in a file named test_<name>.py next to the code, with classes that extend unittest.TestCase.',
    'If a test shows a mistake in the code, fix the code, not the test. Do not install anything.',
    points.length ? `Then call ${TOOL} with the same point texts and the exact names of the tests for each. A point that says several things needs a test for each of them. Finish with one short sentence.`
      : `Then call ${TOOL} with 1 to 5 short points that say what the user asked for, each with the exact name of the test that shows it. Leave the name out where no test shows it. Finish with one short sentence.`,
  ].join('\n');
}
// One request for everything that the tests did not notice.
export function stronger({ empty, mistakes, topics = [], own = false }) {
  const missed = mistakes?.missed ?? [];
  return [
    ...(empty ? [`TideCheck ran your new tests against an empty version of the code. Only ${empty.noticed} of ${empty.total} noticed. The others would pass even if the code did nothing. Make them compare real results with expected values.`] : []),
    ...(missed.length ? [`TideCheck put ${mistakes.total} small mistakes into a copy of the code, one at a time. The tests noticed only ${mistakes.noticed}. These were not noticed:`,
      ...missed.slice(0, 6).map(m => `- ${m.file}, line ${m.line}: \`${m.before.replaceAll('`', "'")}\` became \`${m.after.replaceAll('`', "'")}\``),
      'Add tests that notice them. Test what the user would see, with values exactly at the limits. Leave out a change that makes no real difference to the user.', 'Write at most 8 small tests. Do not try the mistakes yourself and write no program for it: TideCheck does that again right after.'] : []),
    ...(own && topics.length ? ['Where they fit this code, also cover:', ...cases(topics).map(c => `- ${c}`)] : []),
    ...(own ? ['Only add tests. Do not change or remove the ones that are there.'] : []),
    'If a new test shows a mistake in the code, fix the code, not the test. Do not change the code only to satisfy a test. Do not install anything. Finish with one short sentence.',
  ].join('\n');
}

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
// The names of the tests that failed, as far as the test tool prints them.
export const failedTests = text => [...new Set([...text.matchAll(/^(?:FAIL|ERROR): (\w+)|^\s*(?:✖|✕|×|not ok \d+ -) (.+?)(?: \([\d.]+ ?m?s\))?$|^FAILED \S+::(\w+)/gm)].map(m => (m[1] ?? m[2] ?? m[3]).trim()).filter(n => n !== 'failing tests:'))].slice(0, 60);
const LOST = /does not provide an export|ERR_MODULE_NOT_FOUND|MODULE_NOT_FOUND|ModuleNotFoundError|ImportError|ERR_REQUIRE|SyntaxError/;

// Runs the tests in a copy, first as they are and then with the code emptied. Good tests fail the second time.
export async function hollow({ root, sources, checks, run, temp, maxFiles = 500, maxBytes = 20e6 }) {
  const unknown = { state: 'unknown' }, tests = checks.filter(c => /^test\b/.test(c.id)); let copy;
  if (!tests.length || !sources.length) return unknown;
  try {
    const keep = await listFiles(root, { maxFiles, maxBytes }); if (!keep) return unknown;
    const stubs = [];
    for (const f of sources) { if (!keep.has(f)) continue; const s = stub(f, await readFile(join(root, f), 'utf8')); if (s === undefined) return unknown; stubs.push([f, s]); }
    if (!stubs.length) return unknown;
    copy = await makeCopy(root, keep, 'hollow', temp);
    const all = async () => { const r = []; for (const k of tests) r.push(await run(k, join(copy, k.folder))); return r; };
    const real = await all(), total = real.reduce((n, r) => n + count(r.summary, 'passed'), 0);
    if (!total || real.some(r => r.status !== 'passed')) return unknown; // for example, the project needs its packages
    for (const [f, s] of stubs) await writeFile(join(copy, f), s);
    const empty = await all();
    if (empty.some(r => !['passed', 'failed'].includes(r.status) || LOST.test(r.output))) return unknown;
    const noticed = Math.max(0, total - empty.reduce((n, r) => n + count(r.summary, 'passed'), 0));
    const failed = failedTests(empty.map(r => r.output).join('\n'));
    return { state: noticed * 2 < total ? 'weak' : 'strong', noticed, total, ...(failed.length >= noticed ? { failed } : {}) };
  } catch { return unknown; }
  finally { if (copy) await dropCopy(copy); }
}
