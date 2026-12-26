import { tempDir } from './temp.js';
import test from 'node:test'; import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'; import { dirname, join } from 'node:path';
import { mask, mistakes, pick, harmful, mistakeTest } from '../src/mutate.js';
import { findChecks } from '../src/checks.js'; import { runCheck } from '../src/run.js';

const made = (file, text) => mistakes(file, text).map(m => m.after);
const applied = (file, text) => mistakes(file, text).map(m => text.slice(0, m.at) + m.to + text.slice(m.at + m.length));

test('mistakes: Python', () => {
  assert.deepEqual(made('a.py', 'if price < 0 and ok:\n'), ['if False and (price < 0 and ok):', 'if price <= 0 and ok:', 'if price < 1 and ok:', 'if price < 0 or ok:']);
  assert.deepEqual(made('a.py', 'x = a*b // c\n'), ['x = a/b // c', 'x = a*b * c']);
  assert.deepEqual(made('a.py', 'return True\n'), ['return False']);
});
test('mistakes: JavaScript and TypeScript', () => {
  assert.deepEqual(made('a.js', 'if (a >= 10) return a + b;'), ['if (false && (a >= 10)) return a + b;', 'if (a > 10) return a + b;', 'if (a >= 11) return a + b;', 'if (a >= 10) return a - b;']);
  assert.deepEqual(made('a.ts', 'const m: Map<string, number> = make<T>(a === b);'), ['const m: Map<string, number> = make<T>(a !== b);']);
  assert.deepEqual(made('a.d.ts', 'export const a = 1;'), []);
});
test('mistakes: Go and Rust', () => {
  assert.deepEqual(made('a.go', 'if v := f(x); v < 2 && ok {'), ['if v := f(x); false && (v < 2 && ok) {', 'if v := f(x); v <= 2 && ok {', 'if v := f(x); v < 3 && ok {', 'if v := f(x); v < 2 || ok {']);
  assert.deepEqual(made('a.go', 'func f(p *T, c <-chan int) *T { return p }'), []);
  assert.deepEqual(made('a.rs', "fn f<'a>(v: &'a Vec<i32>) -> bool { v.len() > 3 }"), ["fn f<'a>(v: &'a Vec<i32>) -> bool { v.len() >= 3 }", "fn f<'a>(v: &'a Vec<i32>) -> bool { v.len() > 4 }"]);
  assert.deepEqual(made('a.rs', 'if let Some(x) = y { run(|| x) }\n#[cfg(test)]\nmod tests { fn t() { assert!(1 < 2); } }'), []);
});
test('mistakes: quoted text, comments, imports and signs that are no maths stay as they are', () => {
  assert.deepEqual(made('a.py', '# a < 1\nfrom x import a\ns = "1 < 2" + "b"\n"""if x < 1:\n"""\ndef f(*args, **kw): ...\nf(-x)\ng = f"{a}" + f"{b}"\n'), []);
  assert.deepEqual(made('a.js', "// a < 1\nimport * as x from 'y';\nconst r = /a < 1 [/] \"/g, t = `a < ${ `1 < ${'}'}` } < 2`;\n/* 1 */ const f = () => -x;"), []);
  assert.equal(mask('a = "x\\"y" # z\nb', 'py').length, 'a = "x\\"y" # z\nb'.length);
});
test('mistakes: changed Python is still Python', { skip: spawnSync('python', ['--version']).status !== 0 }, () => {
  const text = 'def f(a, b=2):\n    if (a < 1 and\n            b > 2):\n        raise ValueError("a < b")\n    elif not a: return {1: a}[1]\n    return [x * 2 for x in range(3) if x % 2 == 0] and a - b\n';
  const all = applied('a.py', text); assert.ok(all.length > 12);
  const r = spawnSync('python', ['-c', 'import sys,json\nfor t in json.load(sys.stdin): compile(t,"x","exec")'], { input: JSON.stringify(all), encoding: 'utf8' }); assert.equal(r.status, 0, r.stderr);
});
test('mistakes: a fair choice when there are too many', () => {
  const all = mistakes('a.py', Array.from({ length: 50 }, (_, i) => `a${i} = b < ${i}\n`).join('')), some = pick(all, 25);
  assert.equal(some.length, 25); assert.equal(new Set(some.map(m => m.line)).size, 25); assert.ok(some.some(m => m.line > 40) && some.some(m => m.line < 10)); assert.equal(pick(all, 999).length, all.length);
});
test('mistakes: code that could do harm is never changed, nor code that uses it', () => {
  const bad = harmful(new Map(Object.entries({ 'clean.py': 'import shutil\nshutil.rmtree(p)', 'app.py': 'import clean\nif a < 1: clean.go()', 'top.py': 'from app import x', 'sum.py': '# never calls subprocess\ndef f(a): return a + 1', 'net.mjs': "import x from 'node:http'", 'go.go': 'os.RemoveAll(p)', 'test_x.py': 'shutil.rmtree(p)' })));
  assert.deepEqual([...bad].sort(), ['app.py', 'clean.py', 'go.go', 'net.mjs', 'top.py']);
});

const subprocess = { spawn: spec => {
  const c = spawn(spec.argv[0], spec.argv.slice(1), { cwd: spec.cwd, env: { ...process.env, ...spec.env, NODE_TEST_CONTEXT: undefined }, windowsVerbatimArguments: true, windowsHide: true, signal: spec.signal }), out = { stdout: '', stderr: '' };
  for (const k of ['stdout', 'stderr']) c[k].on('data', d => { out[k] += d; });
  return Promise.resolve({ collected: Object.fromEntries(['stdout', 'stderr'].map(k => [k, { readFrom: () => ({ text: out[k] }) }])), done: new Promise((ok, no) => { c.on('error', no); c.on('close', code => ok({ exitCode: code })); }) });
} };
async function tryOn(files, sources, options) {
  const root = tempDir('tc-mis-'), temp = tempDir('tc-mis-tmp-');
  for (const [f, t] of Object.entries(files)) { mkdirSync(dirname(join(root, f)), { recursive: true }); writeFileSync(join(root, f), t); }
  const result = await mistakeTest({ root, sources, temp, checks: await findChecks(root, { touched: sources }), run: (k, cwd, ms) => runCheck(subprocess, k, { cwd, timeoutMs: ms }), ...options });
  for (const [f, t] of Object.entries(files)) assert.equal(readFileSync(join(root, f), 'utf8'), t); assert.deepEqual(readdirSync(temp), []);
  return result;
}
const PKG = '{"type":"module","scripts":{"test":"node --test"}}', T = "import test from 'node:test'; import assert from 'node:assert/strict'; import { f } from './f.js';\n";
test('mistake test: finds the line that no test looks at', async () => {
  const r = await tryOn({ 'package.json': PKG, 'f.js': 'export function f(a) {\n  if (a < 0) throw new Error("no");\n  return a * 2;\n}\n', 'f.test.js': T + "test('doubles', () => assert.equal(f(4), 8));\n" }, ['f.js']);
  assert.equal(r.state, 'done'); assert.equal(r.total, 5); assert.equal(r.noticed, 2); assert.ok(r.missed.every(m => m.line === 2 && m.file === 'f.js')); assert.equal(r.missed.length, 3);
});
test('mistake test: TypeScript', async () => {
  const r = await tryOn({ 'package.json': PKG, 'f.ts': 'export const f = (a: number): boolean => a > 10;\n', 'f.test.js': T.replace('./f.js', './f.ts') + "test('limit', () => { assert.equal(f(10), false); assert.equal(f(11), true); });\n" }, ['f.ts']);
  assert.deepEqual([r.state, r.noticed, r.total], ['done', 2, 2]);
});
test('mistake test: Python does not reuse what it built from the code before', { skip: spawnSync('python', ['--version']).status !== 0 }, async () => {
  const r = await tryOn({ 'm.py': 'def f(a, b):\n    return a + b\n', 'test_m.py': 'import unittest\nfrom m import f\nclass T(unittest.TestCase):\n    def test_a(self): self.assertEqual(f(2, 3), 5)\n' }, ['m.py']);
  assert.deepEqual([r.state, r.noticed, r.total], ['done', 1, 1]);
});
test('mistake test: an endless loop counts as noticed, broken code does not count, harm is skipped', async () => {
  const base = { 'package.json': '{"scripts":{"test":"x"}}', 'f.js': 'a = b + c;\nd = e - f;\n' }, answers = r => { let n = 0; return async () => ({ output: '', status: 'passed', ...(n++ < 2 ? {} : r) }); };
  assert.equal((await tryOn(base, ['f.js'], { run: answers({ status: 'timeout' }) })).noticed, 2);
  assert.equal((await tryOn(base, ['f.js'], { run: answers({ status: 'failed', output: 'SyntaxError: x' }) })).state, 'unknown');
  assert.equal((await tryOn({ ...base, 'f.js': 'fs.rmSync(a + b)' }, ['f.js'], { run: answers({}) })).state, 'skipped');
  assert.equal((await tryOn(base, ['f.js'], { run: async () => ({ status: 'failed', output: '' }) })).state, 'unknown');
});
test('mistake test: Go and Rust, with a pretend test program', async () => {
  for (const [file, project] of [['f.go', 'go.mod'], ['src/lib.rs', 'Cargo.toml']]) {
    let calls = 0; const text = file.endsWith('go') ? 'package f\nfunc F(a int) bool { return a > 10 }\n' : 'pub fn f(a: i32) -> bool { a > 10 }\n';
    const r = await tryOn({ [project]: 'x', [file]: text }, [file], { workers: 1, run: async (k, cwd) => { calls++; assert.match(k.command, /^(go test|cargo test)/); return readFileSync(join(cwd, file), 'utf8').includes('>=') ? { status: 'failed', output: 'FAIL' } : { status: 'passed', output: '' }; } });
    assert.deepEqual([r.noticed, r.total, calls], [1, 2, 4]);
  }
});
test('mistake test: stops in time', async () => {
  let t = 0; const r = await tryOn({ 'package.json': '{"scripts":{"test":"x"}}', 'f.js': Array.from({ length: 40 }, () => 'a = b + c;').join('\n') }, ['f.js'], { workers: 1, now: () => t, run: async () => { t += 5000; return { status: 'passed', output: '' }; } });
  assert.ok(r.total < 9 && r.total > 3, String(r.total)); assert.equal(r.possible, 40);
});

test('mistakes: rounding the wrong way, in each language', () => {
  assert.deepEqual(made('a.py', 'from decimal import ROUND_HALF_UP\nx = a.quantize(C, rounding=ROUND_HALF_UP)\ny = f(decimal.ROUND_DOWN, d.ROUND_UP, math.floor(b))\n'), ["x = a.quantize(C, rounding='ROUND_HALF_EVEN')", "y = f('ROUND_UP', d.ROUND_UP, math.floor(b))", 'y = f(decimal.ROUND_DOWN, d.ROUND_UP, math.ceil(b))']);
  assert.deepEqual(made('a.js', 'const x = Math.round(a);'), ['const x = Math.floor(a);']); assert.deepEqual(made('a.go', 'x := math.Round(a)'), ['x := math.Floor(a)']); assert.deepEqual(made('a.rs', 'let x = a.round();'), ['let x = a.floor();']);
});
