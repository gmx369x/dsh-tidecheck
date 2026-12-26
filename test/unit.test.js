import { tempDir } from './temp.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, mkdirSync, rmSync, readFileSync } from 'node:fs';
import { spawn, spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { makeGuard } from '../src/guard.js';
import { snapshot, diff, isTest, isCode } from '../src/watch.js';
import { findChecks } from '../src/checks.js';
import { summarize, signature, runCheck } from '../src/run.js';
import { weakened } from '../src/protect.js';
import { price, spend, newTask, overLimit } from '../src/limits.js';
import { decide } from '../src/decide.js';
import { makeStore } from '../src/store.js';

const dir = (files = {}) => {
  const d = tempDir();
  for (const [f, t] of Object.entries(files)) { mkdirSync(join(d, f, '..'), { recursive: true }); writeFileSync(join(d, f), t); }
  return d;
};
const LIMITS = { minutes: 30, steps: 150, dollars: 0.1 };

test('guard: a fault gives the fallback and never throws', async () => {
  const g = makeGuard({ now: () => 0, log() {} });
  assert.equal(await g.run('x', async () => { throw new Error('boom'); }, 'safe'), 'safe');
  assert.equal(g.off(), false);
});
test('guard: three faults in a day switch it off, the next day it is on again', async () => {
  let t = 1e12; const g = makeGuard({ now: () => t, log() {} });
  for (let i = 0; i < 3; i++) await g.run('x', () => { throw new Error('boom'); });
  assert.equal(g.off(), true);
  assert.equal(await g.run('x', () => 'ran', 'skipped'), 'skipped');
  t += 24 * 3600e3 + 1;
  assert.equal(g.off(), false);
});

test('watch: finds added, changed and removed files and ignores node_modules', async () => {
  const d = dir({ 'a.js': '1', 'b.js': '2', 'node_modules/x/i.js': '3' });
  const a = await snapshot(d);
  assert.deepEqual([...a.files.keys()].sort(), ['a.js', 'b.js']);
  writeFileSync(join(d, 'a.js'), '1234'); rmSync(join(d, 'b.js')); writeFileSync(join(d, 'c.js'), '5');
  assert.deepEqual(diff(a, await snapshot(d)), { added: ['c.js'], changed: ['a.js'], removed: ['b.js'] });
});
test('watch: gives up on a very large folder', async () => {
  const d = dir(Object.fromEntries(Array.from({ length: 30 }, (_, i) => [`f${i}.js`, 'x'])));
  assert.equal((await snapshot(d, { maxFiles: 10 })).complete, false);
});
test('watch: knows test files and code files', () => {
  for (const f of ['a.test.js', 'src/b.spec.tsx', 'tests/test_x.py', 'pkg/x_test.go', '__tests__/a.js']) assert.ok(isTest(f), f);
  for (const f of ['latest.js', 'src/contest.py']) assert.ok(!isTest(f), f);
  assert.ok(isCode('index.html')); assert.ok(!isCode('README.md')); assert.ok(!isCode('photo.png'));
});

test('checks: finds package scripts and skips the npm placeholder', async () => {
  const d = dir({ 'package.json': JSON.stringify({ scripts: { test: 'node --test', lint: 'eslint .', dev: 'vite' } }) });
  assert.deepEqual((await findChecks(d)).map(c => c.id), ['test', 'lint']);
  const e = dir({ 'package.json': JSON.stringify({ scripts: { test: 'echo "Error: no test specified" && exit 1' } }) });
  assert.deepEqual(await findChecks(e), []);
});
test('checks: the fingerprint changes with the command, its pre-script and the script file behind it', async () => {
  const pkg = s => JSON.stringify({ scripts: s });
  const d = dir({ 'package.json': pkg({ test: 'node run.js' }), 'run.js': '1' });
  const f = async () => (await findChecks(d))[0].fingerprint;
  const one = await f(); writeFileSync(join(d, 'run.js'), '2'); const two = await f();
  writeFileSync(join(d, 'package.json'), pkg({ test: 'node run.js', pretest: 'del x' })); const three = await f();
  assert.equal(new Set([one, two, three]).size, 3);
});
test('checks: editing a test file does not ask again', async () => {
  const d = dir({ 'package.json': JSON.stringify({ scripts: { test: 'node --test a.test.js' } }), 'a.test.js': '1' });
  const one = (await findChecks(d))[0].fingerprint; writeFileSync(join(d, 'a.test.js'), '2');
  assert.equal((await findChecks(d))[0].fingerprint, one);
});
test('checks: a damaged package.json gives no checks', async () => { assert.deepEqual(await findChecks(dir({ 'package.json': '{oops' })), []); });
test('checks: python, rust and go', async () => {
  assert.equal((await findChecks(dir({ 'tests/test_a.py': '' })))[0].command, 'python -m pytest -q');
  assert.equal((await findChecks(dir({ 'Cargo.toml': '' })))[0].command, 'cargo test');
  assert.equal((await findChecks(dir({ 'go.mod': '' })))[0].command, 'go test ./...');
});

test('run: reads the counts of common test tools', () => {
  assert.equal(summarize('ℹ tests 3\nℹ pass 2\nℹ fail 1'), '1 failed, 2 passed');
  assert.equal(summarize('Tests:       1 failed, 41 passed, 42 total'), '1 failed, 41 passed');
  assert.equal(summarize('===== 42 passed in 0.1s ====='), '42 passed');
  assert.equal(summarize('hello'), '');
});
test('run: the same failure has the same signature in spite of times and paths', () => {
  assert.equal(signature('not ok 1 (12.5ms) at 10:22:01'), signature('not ok 1 (99.1ms) at 11:00:59'));
  assert.notEqual(signature('expected 1 got 2'), signature('expected 1 got undefined'));
});
const fakeProc = (exitCode, out, ms = 0) => ({ spawn: async spec => {
  let stop; const done = new Promise(r => { stop = () => r({ exitCode: null, signal: 'SIGTERM' }); if (ms >= 0) setTimeout(() => r({ exitCode, signal: null }), ms); });
  spec.signal?.addEventListener('abort', stop);
  return { done, terminate: stop, collected: { stdout: { readFrom: () => ({ text: out }) }, stderr: { readFrom: () => ({ text: '' }) } } };
} });
const check = { id: 'test', label: 'Tests', command: 'npm test' };
test('run: passed, failed, tool missing, timeout and stopped', async () => {
  const go = (p, o = {}) => runCheck(p, check, { cwd: '.', timeoutMs: 1000, ...o }).then(r => r.status);
  assert.equal(await go(fakeProc(0, 'ok')), 'passed');
  assert.equal(await go(fakeProc(1, 'bad')), 'failed');
  assert.equal(await go(fakeProc(1, "'npm' is not recognized as an internal or external command")), 'missing');
  assert.equal(await go(fakeProc(1, 'sh: npm: command not found')), 'missing');
  assert.equal(await go(fakeProc(0, '', -1), { timeoutMs: 30 }), 'timeout');
  const c = new AbortController(); setTimeout(() => c.abort(), 20);
  assert.equal(await go(fakeProc(0, '', -1), { signal: c.signal }), 'stopped');
});

test('protect: notices deleted, skipped and loosened tests', () => {
  const b = new Map([['a.test.js', "test('x',()=>{assert(1);assert(2)});test('y',()=>{assert(3)})"], ['b.test.js', "test('z',()=>assert(1))"], ['c.test.js', "test('q',()=>{expect(1);expect(2)})"]]);
  const a = new Map([['a.test.js', "test.skip('x',()=>{assert(1);assert(2)});test('y',()=>{assert(3)})"], ['c.test.js', "test('q',()=>{expect(1)})"]]);
  assert.deepEqual(weakened(b, a), [{ file: 'a.test.js', why: 'skipped' }, { file: 'b.test.js', why: 'deleted' }, { file: 'c.test.js', why: 'fewer checks' }]);
  assert.deepEqual(weakened(b, b), []);
});
test('protect: a renamed test file is not a deleted one', () => {
  assert.deepEqual(weakened(new Map([['a.test.js', "test('x',()=>assert(1))"]]), new Map([['b.test.js', "test('x',()=>assert(1))"]])), []);
});

test('limits: price follows peak hours, unknown models have none', () => {
  const u = { input: 1e6, cached: 0, output: 1e6 };
  assert.equal(price(u, 'deepseek-flash', new Date('2026-12-28T12:00:00Z')), 0.75);
  assert.equal(price(u, 'deepseek-flash', new Date('2026-12-28T07:00:00Z')), 1.5);
  assert.equal(price(u, 'deepseek-flash', new Date('2026-12-27T07:00:00Z')), 0.75);
  assert.equal(price(u, 'other', new Date()), null);
});
test('limits: time, steps and money; waiting for the user is not counted', () => {
  const t = newTask(0);
  assert.equal(overLimit(t, LIMITS, 29 * 60e3), null);
  assert.equal(overLimit(t, LIMITS, 31 * 60e3).kind, 'time');
  assert.equal(overLimit({ ...t, waited: 5 * 60e3 }, LIMITS, 31 * 60e3), null);
  assert.equal(overLimit({ ...t, steps: 150 }, LIMITS, 1).kind, 'steps');
  assert.equal(overLimit({ ...t, share: 1.1 }, LIMITS, 1).kind, 'cost');
});

const r = (status, extra = {}) => ({ id: 'test', label: 'Tests', status, output: 'x is wrong', signature: 's1', ...extra });
test('decide: every result word', () => {
  const d = o => decide({ results: [], weak: [], rounds: 0, maxFixes: 2, ...o });
  assert.equal(d({ results: [r('passed')] }).state, 'passed');
  assert.equal(d({ results: [r('passed'), r('missing')] }).state, 'partly');
  assert.equal(d({ results: [r('passed')], weak: [{ file: 'a', why: 'deleted' }] }).state, 'partly');
  assert.equal(d({ results: [] }).state, 'unverified');
  assert.equal(d({ results: [r('missing')] }).state, 'unverified');
  assert.equal(d({ results: [r('timeout')] }).state, 'unverified');
});
test('decide: asks for a fix, with the cause first, and at most twice', () => {
  const base = { results: [r('failed')], weak: [], maxFixes: 2 };
  const one = decide({ ...base, rounds: 0 });
  assert.equal(one.state, 'fixing'); assert.match(one.steer, /cause/i); assert.match(one.steer, /x is wrong/);
  assert.equal(decide({ ...base, rounds: 1, lastSignature: 'other' }).state, 'fixing');
  const end = decide({ ...base, rounds: 2, lastSignature: 'other' });
  assert.equal(end.state, 'failed'); assert.equal(end.steer, undefined);
});
test('decide: the same failure twice in a row stops the fixing', () => {
  assert.equal(decide({ results: [r('failed')], weak: [], rounds: 1, maxFixes: 2, lastSignature: 's1' }).state, 'failed');
});
test('decide: long output is shortened, the end is kept', () => {
  const s = decide({ results: [r('failed', { output: 'a'.repeat(20000) + 'THE END' })], weak: [], rounds: 0, maxFixes: 2 }).steer;
  assert.ok(s.length < 5000); assert.match(s, /THE END/);
});

test('store: keeps approvals per project and survives a damaged file', () => {
  const d = dir(); const s = makeStore(d);
  s.approve('C:/p', [{ id: 'test', fingerprint: 'f1' }]);
  assert.equal(makeStore(d).approved('C:/p', { id: 'test', fingerprint: 'f1' }), true);
  assert.equal(makeStore(d).approved('C:/p', { id: 'test', fingerprint: 'f2' }), false);
  assert.equal(makeStore(d).approved('C:/other', { id: 'test', fingerprint: 'f1' }), false);
  writeFileSync(join(d, 'approvals.json'), '{broken');
  assert.equal(makeStore(d).approved('C:/p', { id: 'test', fingerprint: 'f1' }), false);
});
test('store: a chat id cannot reach another folder', () => {
  const d = dir(); const s = makeStore(d); s.card('../../evil', 1, { state: 'passed' });
  assert.equal(s.cards('../../evil')[1].state, 'passed');
  assert.throws(() => readFileSync(join(d, '..', '..', 'evil.json')));
});
test('run: never passes the environment of the app on to a check', async () => {
  let env; process.env.FAKE_SECRET_KEY = 'x';
  await runCheck({ spawn: async s => { env = s.env; return { done: Promise.resolve({ exitCode: 0 }) }; } }, check, { cwd: '.', timeoutMs: 100 });
  delete process.env.FAKE_SECRET_KEY;
  assert.deepEqual(env, { CI: '1', NO_COLOR: '1' });
});
test('run: the card starts at the first real error', async () => {
  const { excerpt } = await import('../src/run.js');
  assert.match(excerpt('> test\n> node --test\n\n✖ adds\nℹ tests 1\n\n✖ failing tests:\n\ntest at sum.test.js:4:1\nAssertionError: 11 !== 5'), /^✖ failing tests/);
  assert.match(excerpt('line\nFAIL src/a.test.ts\n  Expected 1'), /^FAIL/);
  assert.equal(excerpt('nothing special'), 'nothing special');
  assert.ok(excerpt('x'.repeat(9000)).length <= 6000);
});
// Starts real programs the way the app does.
const real = { async spawn({ argv, cwd, env, signal }) {
  const p = spawn(argv[0], argv.slice(1), { cwd, env: { ...process.env, ...env }, signal, windowsHide: true }), text = { stdout: '', stderr: '' };
  for (const k of ['stdout', 'stderr']) p[k].on('data', x => { text[k] += x; });
  return { done: new Promise((ok, no) => { p.on('error', no); p.on('close', exitCode => ok({ exitCode })); }), collected: { stdout: { readFrom: () => ({ text: text.stdout }) }, stderr: { readFrom: () => ({ text: text.stderr }) } } };
} };
const PY = 'import unittest\nclass T(unittest.TestCase):\n    def test_a(self):\n        self.assertEqual(1, 1)\n';
const commands = async (d, where) => (await findChecks(d, where)).map(c => [c.folder, c.command]);
test('checks: finds the project in a subfolder, from the changed file or by looking', async () => {
  const d = dir({ 'runway/runway.py': 'x=1', 'runway/test_runway.py': PY });
  assert.deepEqual(await commands(d), [['runway', 'python -m unittest']]);
  assert.deepEqual(await commands(d, { touched: ['runway/runway.py'] }), [['runway', 'python -m unittest']]);
  const c = (await findChecks(d))[0]; assert.match(c.label, /runway/); assert.notEqual(c.id, 'test');
});
test('checks: the main folder and the changed subfolder are both checked, other subfolders are not', async () => {
  const p = s => JSON.stringify({ scripts: { test: s } }), d = dir({ 'package.json': p('r'), 'a/package.json': p('a'), 'a/src/x.js': '', 'b/package.json': p('b') });
  assert.deepEqual((await commands(d, { touched: ['a/src/x.js'] })).map(c => c[0]), ['', 'a']);
  assert.deepEqual((await commands(d)).map(c => c[0]), ['']);
  assert.deepEqual((await commands(d, { folders: ['b'] })).map(c => c[0]), ['', 'b']);
});
test('checks: never leaves the project, never starts inside a tests folder or a package', async () => {
  const d = dir({ 'app/tests/unit/test_a.py': PY, 'app/core.py': '' });
  assert.deepEqual(await commands(d, { touched: ['app/tests/unit/test_a.py'] }), [['app', 'python -m unittest discover -s tests/unit']]);
  const q = dir({ 'lib/pkg/__init__.py': '', 'lib/pkg/test_x.py': PY });
  assert.deepEqual(await commands(q, { touched: ['lib/pkg/test_x.py'] }), [['lib', 'python -m unittest']]);
  assert.deepEqual(await commands(dir({}), { folders: ['..', '../x'], touched: ['../y/a.py'] }), []);
});
test('checks: too many subfolders are counted, not forgotten', async () => {
  const d = dir(Object.fromEntries([1, 2, 3, 4, 5, 6, 7].map(n => [`p${n}/test_a.py`, PY])));
  const found = await findChecks(d); assert.equal(found.length, 5); assert.equal(found.more, 2);
});
test('checks: unittest or pytest, by what the tests use', async () => {
  const one = async files => (await commands(dir(files))).map(c => c[1]);
  assert.deepEqual(await one({ 'test_a.py': PY }), ['python -m unittest']);
  assert.deepEqual(await one({ 'tests/test_a.py': PY }), ['python -m unittest discover -s tests']);
  assert.deepEqual(await one({ 'tests/__init__.py': '', 'tests/test_a.py': PY }), ['python -m unittest']);
  assert.deepEqual(await one({ 'a_test.py': PY }), [process.platform === 'win32' ? 'python -m unittest discover -p *_test.py' : 'python -m unittest discover -p "*_test.py"']);
  assert.deepEqual(await one({ 'test_a.py': 'def test_a(): assert 1' }), ['python -m pytest -q']);
  assert.deepEqual(await one({ 'test_a.py': PY + 'import pytest' }), ['python -m pytest -q']);
  assert.deepEqual(await one({ 'test_a.py': PY, 'pyproject.toml': '[tool.pytest.ini_options]' }), ['python -m pytest -q']);
});
test('checks: a strange folder name never gets into the command, and sample projects are left alone', async () => {
  const d = dir({ 'tests/a & del x/test_a.py': PY, 'tests/fixtures/broken/test_b.py': PY });
  assert.deepEqual((await commands(d)).map(c => c[1]), ['python -m pytest -q']);
  assert.deepEqual(await commands(dir({ 'tests/fixtures/broken/test_b.py': PY })), []);
});
test('run: real Python in a subfolder: pass, fail, nothing to run, and files that end in _test', async t => {
  if (spawnSync('python', ['--version'], { shell: true }).status !== 0) return t.skip('Python is not installed');
  const go = async files => { const d = dir(files), [c] = await findChecks(d); return runCheck(real, c, { cwd: join(d, c.folder), timeoutMs: 30e3 }); };
  const brief = r => [r.status, r.summary];
  assert.deepEqual(brief(await go({ 'sub/test_a.py': PY })), ['passed', '1 passed']);
  assert.deepEqual(brief(await go({ 'sub/test_a.py': PY.replace('1, 1', '1, 2') })), ['failed', '1 failed, 0 passed']);
  assert.deepEqual(brief(await go({ 'sub/a_test.py': PY })), ['passed', '1 passed']);
  assert.deepEqual(brief(await go({ 'sub/tests/unit/test_a.py': 'import calc\n' + PY, 'sub/calc.py': '' })), ['passed', '1 passed']);
  assert.deepEqual(brief(await go({ 'sub/test_a.py': PY.replace('    def', '    @unittest.skip("later")\n    def') })), ['missing', '0 passed']);
});
test('decide: folders that were left out are never a full pass', () => {
  assert.equal(decide({ results: [r('passed')], left: true, weak: [], rounds: 0, maxFixes: 2 }).state, 'partly');
});
test('run: reads unittest results', async () => {
  const { excerpt } = await import('../src/run.js');
  assert.equal(summarize('.....\nRan 21 tests in 0.013s\n\nOK'), '21 passed');
  assert.equal(summarize('Ran 21 tests in 0.004s\n\nFAILED (failures=2, errors=1, skipped=3)'), '3 failed, 15 passed');
  assert.equal(summarize('Ran 1 test in 0.004s\n\nOK (skipped=1)'), '0 passed');
  assert.match(excerpt('..error: Expecting property name\n' + '='.repeat(70) + '\nFAIL: test_a (t.T)\nboom'), /FAIL: test_a/);
  assert.doesNotMatch(excerpt('..error: Expecting property name\n' + '='.repeat(70) + '\nFAIL: test_a (t.T)\nboom'), /Expecting/);
});
test('protect: skipped unittest tests are noticed', () => {
  const w = t => weakened(new Map([['test_a.py', PY]]), new Map([['test_a.py', t]]));
  assert.equal(w(PY.replace('    def', '    @unittest.skip("x")\n    def')).length, 1);
  assert.equal(w(PY.replace('self.assert', 'self.skipTest("x"); self.assert')).length, 1);
  assert.equal(w(PY).length, 0);
});
test('limits: V4 Pro has its own price and its own limit', () => {
  const day = new Date('2026-12-26T07:50:00Z'), u = { input: 57139, cached: 729344, output: 27001 }, L = { minutes: 30, steps: 150, dollars: 0.1, dollarsPro: 0.5 };
  const cost = price(u, 'deepseek-v4-pro', day); assert.ok(cost > 0.106 && cost < 0.108);
  const t = newTask(0); t.steps = 1; spend(t, u, 'deepseek-v4-pro', day, L); assert.equal(overLimit(t, L, 1), null); // an ordinary task goes on
  for (let i = 0; i < 4; i++) spend(t, u, 'deepseek-v4-pro', day, L); assert.match(overLimit(t, L, 1).text, /\$0\.54/);
  const f = newTask(0); for (let i = 0; i < 4; i++) spend(f, u, 'deepseek-flash', day, L); assert.match(overLimit(f, L, 1).text, /\$0\.1/);
});
