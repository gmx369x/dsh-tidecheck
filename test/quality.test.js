import { tempDir } from './temp.js';
import test from 'node:test'; import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'; import { join } from 'node:path';
import { clean, merge, outcome, goalTool, TOOL } from '../src/goals.js';
import { kindOf, request, hollow } from '../src/starter.js';
import { SETS, hiddenIn, makeFocus } from '../src/focus.js';
import { findChecks } from '../src/checks.js'; import { runCheck } from '../src/run.js';

const passed = [{ id: 'test', status: 'passed' }], files = o => new Map(Object.entries(o));

test('points: 1 to 5, short, no empty or double ones', () => {
  assert.deepEqual(clean([' a\n b ', { text: 'c', test: ' t ' }, '', null, 7, 'A b']), [{ text: 'a b' }, { text: 'c', test: 't' }]);
  assert.equal(clean(['1', '2', '3', '4', '5', '6']).length, 5); assert.equal(clean(['x'.repeat(999)])[0].text.length, 200);
  for (const bad of [undefined, 'text', {}, 3]) assert.deepEqual(clean(bad), []);
});
test('points: DeepSeek can add test names and points, but never drop or reword one', () => {
  const one = merge(undefined, clean(['Adds numbers', 'Rejects text']));
  const two = merge(one, clean([{ text: 'adds  numbers', test: 'adds' }, 'Something easier']));
  assert.deepEqual(two.points, [{ text: 'Adds numbers', test: 'adds' }, { text: 'Rejects text' }, { text: 'Something easier' }]);
  assert.deepEqual(merge(two, []).points, two.points);
});
test('points: what the user edited or skipped stays that way', () => {
  const mine = { points: [{ text: 'Mine' }], edited: true };
  assert.deepEqual(merge(mine, clean([{ text: 'Mine', test: 't' }, 'Other'])).points, [{ text: 'Mine', test: 't' }]);
  assert.deepEqual(merge({ points: [], skipped: true }, clean(['Again'])), { points: [], skipped: true });
});
test('points: a test counts only when it exists, was not skipped and its check passed', () => {
  const tests = files({
    'a.test.js': "test('adds', () => {});\ntest.skip('skipped one', () => {});\nit('odd', { skip: true }, () => {});",
    'app/test_b.py': 'class T(TestCase):\n    @unittest.skip("later")\n    def test_later(self): pass\n\n    def test_now(self): pass\n' });
  const of = (name, results = passed) => outcome([{ text: 'p', test: name }], { tests, results })[0].state;
  assert.equal(of('adds'), 'tested'); assert.equal(of('T.test_now'), 'tested'); assert.equal(of('a.test.js > adds'), 'open');
  for (const n of ['skipped one', 'odd', 'test_later', 'add', 'missing', undefined]) assert.equal(of(n), 'open', String(n));
  assert.equal(of('adds', [{ id: 'test', status: 'failed' }]), 'open'); assert.equal(of('adds', [{ id: 'lint', status: 'passed' }]), 'open'); assert.equal(of('adds', []), 'open');
  assert.equal(of('adds', [{ id: 'test@app', status: 'passed' }]), 'open'); assert.equal(of('test_now', [{ id: 'test@app', status: 'passed' }]), 'tested');
  assert.equal(of('test_now', [{ id: 'test:x@app', status: 'passed' }, { id: 'test@app', status: 'failed' }]), 'open');
});
test('the goal tool is small, answers plainly and never throws at DeepSeek for odd input', async () => {
  const seen = [], t = goalTool({ set: (agent, list) => { seen.push(list); return { points: list }; } });
  assert.equal(t.name, TOOL); assert.ok(JSON.stringify({ name: t.name, description: t.description, parameters: t.parameters }).length / 4 < 400);
  assert.match(await t.execute({ points: [{ text: 'Adds' }] }, { agent: {} }), /1\. Adds/); assert.match(await t.execute({}, { agent: {} }), /at least one/i);
  assert.equal(seen.length, 1); assert.deepEqual(t.output.render({}, 'x'), [{ type: 'text', text: 'x' }]);
  assert.match(await goalTool({ set: () => ({ points: [], skipped: true }) }).execute({ points: [{ text: 'A' }] }, {}), /does not want/i);
  assert.match(await goalTool({ set: () => undefined }).execute({ points: [{ text: 'A' }] }, {}), /not needed/i);
});

test('starter tests: only where they make sense', () => {
  const T = [{ id: 'test' }], L = [{ id: 'lint' }];
  assert.deepEqual(kindOf(['a.js', 'lib/b.mjs'], []), { kind: 'node', sources: ['a.js', 'lib/b.mjs'] });
  assert.deepEqual(kindOf(['app/a.py', 'readme.html'], L), { kind: 'python', sources: ['app/a.py'] });
  for (const [touched, checks, own] of [[['a.js'], T], [['a.py'], [{ id: 'test:x@app' }]], [['a.css', 'data.json'], []], [['index.html', 'app.js'], []], [['vite.config.js'], []], [['setup.py', 'pkg/__init__.py'], []], [['a.test.js'], []]]) assert.equal(kindOf(touched, checks, own), undefined, touched.join());
  assert.equal(kindOf(['index.html', 'app.js', 'package.json'], []).kind, 'node');
});
test('starter tests: the request is clear and carries the points', () => {
  const js = request({ kind: 'node', sources: ['src/a.js'] }, [{ text: 'Adds numbers' }]), py = request({ kind: 'python', sources: ['a.py'] }, []);
  assert.match(js, /3 to 8/); assert.match(js, /node --test/); assert.match(js, /Adds numbers/); assert.match(js, /src\/a\.js/); assert.match(js, new RegExp(TOOL));
  assert.match(py, /unittest/); assert.doesNotMatch(py, /node --test|undefined/);
});

const subprocess = { spawn: spec => {
  const c = spawn(spec.argv[0], spec.argv.slice(1), { cwd: spec.cwd, env: { ...process.env, ...spec.env, NODE_TEST_CONTEXT: undefined }, windowsVerbatimArguments: true, windowsHide: true, signal: spec.signal });
  let out = ''; for (const k of ['stdout', 'stderr']) c[k].on('data', d => out += d);
  return { done: new Promise(r => { c.on('close', exitCode => r({ exitCode })); c.on('error', () => {}); }), collected: { stdout: { readFrom: () => ({ text: out }) } } };
} };
async function emptied(project, sources, options = {}) {
  const root = tempDir(), temp = tempDir();
  for (const [f, t] of Object.entries(project)) { mkdirSync(join(root, f, '..'), { recursive: true }); writeFileSync(join(root, f), t); }
  const before = JSON.stringify(readdirSync(root, { recursive: true }).sort());
  const result = await hollow({ root, sources, checks: await findChecks(root, { touched: sources }), temp, run: (k, cwd) => runCheck(subprocess, k, { cwd, timeoutMs: 30e3 }), ...options });
  assert.equal(JSON.stringify(readdirSync(root, { recursive: true }).sort()), before, 'the project is untouched'); for (const f of sources) assert.equal(readFileSync(join(root, f), 'utf8'), project[f]);
  assert.deepEqual(readdirSync(temp), [], 'the copy is removed'); return result;
}
const PKG = '{"type":"module","scripts":{"test":"node --test"}}', ESM = "export const add = (a, b) => a + b;\nexport function no() { throw new Error('no'); }\nexport default add;\n";
const T = "import test from 'node:test'; import assert from 'node:assert/strict'; import def, { add, no } from './sum.js';\n";
test('hollow run: real tests notice that the code is empty', async () => {
  assert.deepEqual(await emptied({ 'package.json': PKG, 'sum.js': ESM, 'sum.test.js': T + "test('adds', () => assert.equal(add(1, 2), 3));\ntest('throws', () => assert.throws(no));\ntest('default', () => assert.equal(def(1, 1), 2));" }, ['sum.js']), { state: 'strong', noticed: 3, total: 3, failed: ['adds', 'throws', 'default'] });
});
test('hollow run: tests that check nothing are weak', async () => {
  assert.deepEqual(await emptied({ 'package.json': PKG, 'sum.js': ESM, 'sum.test.js': T + "test('a', () => { add(1, 2); });\ntest('b', () => assert.ok(add));\ntest('c', () => assert.equal(add(1, 2), 3));" }, ['sum.js']), { state: 'weak', noticed: 1, total: 3, failed: ['c'] });
});
test('hollow run: CommonJS', async () => {
  const r = await emptied({ 'package.json': '{"scripts":{"test":"node --test"}}', 'sum.js': 'const add = (a, b) => a + b;\nmodule.exports = { add, zero: 0 };\n', 'sum.test.js': "const test = require('node:test'), assert = require('node:assert'); const { add } = require('./sum.js');\ntest('adds', () => assert.equal(add(1, 2), 3));\ntest('x', () => {});" }, ['sum.js']);
  assert.deepEqual(r, { state: 'strong', noticed: 1, total: 2, failed: ['adds'] });
});
test('hollow run: Python', { skip: spawnSync('python', ['--version']).status !== 0 }, async () => {
  const r = await emptied({ 'app/sums.py': 'def add(a, b):\n    return a + b\n\nclass Bad(Exception):\n    pass\n', 'app/test_sums.py': 'import unittest\nfrom sums import add, Bad\n\nclass T(unittest.TestCase):\n    def test_add(self):\n        self.assertEqual(add(1, 2), 3)\n    def test_nothing(self):\n        add(1, 2)\n    def test_nothing_too(self):\n        self.assertTrue(Bad)\n' }, ['app/sums.py']);
  assert.deepEqual(r, { state: 'weak', noticed: 1, total: 3, failed: ['test_add'] });
});
test('hollow run: says "unknown" instead of guessing', async () => {
  const good = "import test from 'node:test'; import assert from 'node:assert'; ";
  assert.equal((await emptied({ 'package.json': PKG, 'sum.js': ESM, 'sum.test.js': good + "import 'left-pad-that-is-missing'; test('a', () => {});" }, ['sum.js'])).state, 'unknown'); // needs a package
  assert.equal((await emptied({ 'package.json': PKG, 'all.js': "export * from './sum.js';\n", 'sum.js': ESM, 'sum.test.js': good + "import { add } from './all.js'; test('a', () => assert.equal(add(1, 2), 3));" }, ['all.js'])).state, 'unknown'); // names not known
  assert.equal((await emptied({ 'package.json': PKG, 'sum.js': ESM, 'sum.test.js': T + "test('a', () => {});" }, ['sum.js'], { maxFiles: 2 })).state, 'unknown');
  assert.equal((await emptied({ 'package.json': PKG, 'sum.js': ESM, 'sum.test.js': T }, ['sum.js'], { run: async () => { throw new Error('boom'); } })).state, 'unknown');
});

const TOOLS = ['read', 'write', 'edit', 'pwsh', 'grep', 'web_search', 'read_page', 'skill', 'subagent', 'create_goal', 'deja_recall', 'some_new_tool', TOOL];
const EXTRA = ['agent_teams_create', 'list_papers', 'study_update', 'generate_image', 'ui_card', 'render_ui', 'dsh_im_group_history', 'undo_restore'];
test('tool sets: core and unknown tools are never hidden', () => {
  for (const id of Object.keys(SETS)) assert.deepEqual(hiddenIn(id, TOOLS), [], id);
  assert.deepEqual(hiddenIn('all', EXTRA), []); assert.deepEqual(hiddenIn('nonsense', EXTRA), []);
  assert.deepEqual(hiddenIn('coding', EXTRA), ['agent_teams_create', 'list_papers', 'study_update', 'generate_image', 'ui_card', 'render_ui', 'dsh_im_group_history']);
  assert.ok(!hiddenIn('research', EXTRA).includes('list_papers')); assert.ok(!hiddenIn('images', EXTRA).includes('generate_image'));
});
test('tool sets: fixed at the first message, kept after a restart', () => {
  const dir = tempDir(), hid = [], hide = (a, set) => hid.push([a, set]); let f = makeFocus({ dir, hide });
  assert.equal(f.choose('a', 'coding'), true); assert.equal(f.choose('a', 'nonsense'), false); f.first('a', 'A'); assert.deepEqual(hid, [['A', 'coding']]);
  assert.equal(f.choose('a', 'research'), false); f.first('a', 'A'); assert.equal(hid.length, 1);
  f.first('b', 'B'); assert.equal(hid.length, 1); assert.equal(f.view('b').set, 'all');
  assert.equal(f.standard('research'), true); assert.equal(f.standard('no'), false); f.first('c', 'C'); assert.deepEqual(hid.at(-1), ['C', 'research']); assert.equal(f.view('b').set, 'all');
  f.choose('d', 'all'); f.first('d', 'D'); assert.equal(hid.length, 2);
  f = makeFocus({ dir, hide }); f.opened('c', 'C2'); assert.deepEqual(hid.at(-1), ['C2', 'research']); assert.equal(f.view('c').fixed, true);
  f.opened('old', 'O'); f.opened('d', 'D2'); assert.equal(hid.length, 3); assert.equal(f.view('new').set, 'research'); assert.equal(existsSync(join(dir, 'focus.json')), true);
});
test('the instructions tell DeepSeek to set points, and all of it stays under 400 tokens', () => {
  const t = goalTool({ set: () => {} }); assert.match(t.guidance.text, /Before you write or change code/); assert.ok(t.guidance.text.includes(TOOL)); assert.ok(t.guidance.retirement);
  const size = JSON.stringify([t.name, t.description, t.parameters, t.guidance.text]).length / 4; assert.ok(size < 400, `${size} tokens`);
});
test('without points, the request for tests asks for them too', () => {
  const what = { kind: 'python', sources: ['a.py'] };
  assert.match(request(what, []), /1 to 5 short points that say what the user asked for/); assert.match(request(what, [{ text: 'Adds' }]), /same point texts/);
});
test('points: on Windows the answer warns once per chat about temporary folders, before tests are written', async () => {
  const set = (_a, list) => ({ points: list }), of = id => ({ agent: { session: { id } } }), points = [{ text: 'A' }], win = goalTool({ set, platform: 'win32' });
  assert.match(await win.execute({ points }, of('a')), /The user sees these points[\s\S]*Python[\s\S]*TemporaryDirectory[\s\S]*mkstemp/); assert.doesNotMatch(await win.execute({ points }, of('a')), /mkstemp/, 'once'); assert.match(await win.execute({ points }, of('b')), /mkstemp/);
  assert.doesNotMatch(await win.execute({ points: [{ text: 'A', test: 'test_a' }] }, of('c')), /mkstemp/, 'the tests are written already'); assert.doesNotMatch(await goalTool({ set, platform: 'linux' }).execute({ points }, of('a')), /mkstemp/);
  assert.doesNotMatch(await goalTool({ set: () => undefined, platform: 'win32' }).execute({ points }, of('a')), /mkstemp/);
});
