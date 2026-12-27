import { tempDir } from './temp.js';
import test from 'node:test'; import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, readdirSync, writeFileSync } from 'node:fs'; import { dirname, join } from 'node:path';
import { mistakeTest } from '../src/mutate.js'; import { findChecks } from '../src/checks.js'; import { runCheck } from '../src/run.js';
import { extraBrief, extraRequest, placeFor, readExtra, tryExtra, write } from '../src/extra.js';

const subprocess = { spawn: spec => {
  const c = spawn(spec.argv[0], spec.argv.slice(1), { cwd: spec.cwd, env: { ...process.env, ...spec.env, NODE_TEST_CONTEXT: undefined }, windowsVerbatimArguments: true, windowsHide: true, signal: spec.signal }), out = { stdout: '', stderr: '' };
  for (const k of ['stdout', 'stderr']) c[k].on('data', d => { out[k] += d; });
  return Promise.resolve({ collected: Object.fromEntries(['stdout', 'stderr'].map(k => [k, { readFrom: () => ({ text: out[k] }) }])), done: new Promise((ok, no) => { c.on('error', no); c.on('close', code => ok({ exitCode: code })); }) });
} };
const run = (k, cwd) => runCheck(subprocess, k, { cwd, timeoutMs: 30e3 }), noPython = spawnSync('python', ['--version']).status !== 0;
async function whole(files, source, answer, more = {}) {
  const root = tempDir(), temp = tempDir(); for (const [f, t] of Object.entries(files)) { mkdirSync(dirname(join(root, f)), { recursive: true }); writeFileSync(join(root, f), t); }
  const checks = await findChecks(root, { touched: [source] }), m = await mistakeTest({ root, sources: [source], temp, checks, run }), tests = new Map(Object.entries(files).filter(([f]) => /test/.test(f)));
  const place = placeFor(tests, m.raw), plan = readExtra(JSON.stringify(answer), place.lang), done = await tryExtra({ root, place, plan, missed: m.raw, checks, run, temp, ...more });
  assert.deepEqual(readdirSync(temp), [], 'copies are removed'); assert.deepEqual(readdirSync(root).sort(), [...new Set(Object.keys(files).map(f => f.split('/')[0]))].sort(), 'the project is not touched'); return { m, place, plan, done };
}
const SHOP = 'def total(price, count):\n    if price < 0:\n        raise ValueError("no")\n    if count > 10:\n        return price * count * 0.9\n    return price * count\n\n\ndef lines(path):\n    with open(path, encoding="utf-8") as f:\n        return len(f.read().split("\\n")) - 1\n';
const PY = { 'shop.py': SHOP, 'test_shop.py': 'import unittest\nfrom shop import total\n\n\nclass T(unittest.TestCase):\n    def test_normal(self):\n        self.assertEqual(total(2, 3), 6)\n' };
test('extra tests: Python tests that notice a mistake stay, others go, and a failing one is told', { skip: noPython }, async () => {
  const { m, place, done } = await whole(PY, 'shop.py', { imports: ['import shop', 'import os; os.remove("x")'], tests: [
    { name: 'test_limit', code: 'self.assertEqual(shop.total(10, 10), 100)\nself.assertEqual(shop.total(10, 11), 99)', why: 'Discount from 11' }, { name: 'zero price is fine', code: '    self.assertEqual(shop.total(0, 1), 0)\n    with self.assertRaises(ValueError):\n        shop.total(-0.01, 1)' },
    { name: 'test_same', code: 'self.assertEqual(shop.total(2, 3), 6)' }, { name: 'test_file', code: 'self.assertEqual(shop.lines(self.file("a\\nb\\n")), 2)' }, { name: 'test_wrong', code: 'self.assertEqual(shop.total(1, 1), 2)', why: 'Tax is missing' }, { name: 'test_bad', code: 'import subprocess\nsubprocess.run("x")' }] });
  assert.equal(place.file, 'test_shop_more.py'); assert.ok(m.noticed < m.total); assert.deepEqual(done.tests.map(t => t.name).sort(), ['test_file', 'test_limit', 'test_zero_price_is_fine']); assert.equal(done.failing.length, 1); assert.match(done.failing[0].error, /1 != 2/); assert.ok(done.noticed >= 4, String(done.noticed));
  assert.doesNotMatch(done.text, /os\.remove\("x"\)|test_same|test_wrong|subprocess/); const text = extraRequest({ file: place.file, lang: 'py', mistakes: m, done }); assert.match(text, /Create the file test_shop_more\.py with exactly/); assert.match(text, /test_wrong \(Tax is missing\)/); assert.match(text, /Do not run the tests/);
});
test('extra tests: JavaScript, with import and with require', async () => {
  const code = 'function total(price, count) {\n  if (price < 0) throw new Error("no");\n  return count > 10 ? price * count - 5 : price * count;\n}\n', tests = [{ name: 'no reduction at 10', code: 'assert.equal(total(1, 10), 10);\nassert.equal(total(1, 11), 6);' }, { name: "it's \"free\"", code: 'assert.equal(total(0, 1), 0);\nassert.throws(() => total(-1, 1));' }];
  const a = await whole({ 'package.json': '{"type":"module","scripts":{"test":"node --test"}}', 'src/shop.js': code + 'export { total };\n', 'src/shop.test.js': "import test from 'node:test';\nimport assert from 'node:assert/strict';\nimport { total } from './shop.js';\ntest('normal', () => assert.equal(total(2, 3), 6));\n" }, 'src/shop.js', { imports: ["import { total } from './shop.js';", "import assert from 'node:assert';"], tests });
  assert.equal(a.place.file, 'src/shop.more.test.js'); assert.equal(a.done.tests.length, 2); assert.equal(a.done.failing.length, 0); assert.equal(a.done.text.match(/import assert/g).length, 1);
  const b = await whole({ 'package.json': '{"scripts":{"test":"node --test"}}', 'shop.js': code + 'module.exports = { total };\n', 'shop.test.js': "const test = require('node:test');\nconst assert = require('node:assert');\nconst { total } = require('./shop');\ntest('normal', () => assert.equal(total(2, 3), 6));\n" }, 'shop.js', { imports: ["const { total } = require('./shop');"], tests });
  assert.equal(b.done.tests.length, 2); assert.match(b.done.text, /require\('node:test'\)/);
});
test('extra tests: no place, no tests or a stop give the work back', { skip: noPython }, async () => {
  assert.equal(placeFor(new Map([['shop.test.js', "import { test } from 'vitest'; import './shop.js'"]]), [{ file: 'shop.js' }]), undefined); assert.equal(placeFor(new Map([['a_test.go', 'shop']]), [{ file: 'shop.go' }]), undefined);
  assert.equal(placeFor(new Map([['tests/test_shop.py', 'import unittest, shop'], ['tests/test_shop_more.py', '']]), [{ file: 'shop.py' }]).file, 'tests/test_shop_more2.py');
  assert.equal(readExtra('sorry', 'py'), undefined); assert.deepEqual(readExtra('Here: {"tests":[]}', 'py').tests, []); const stop = new AbortController(); stop.abort();
  assert.equal((await whole(PY, 'shop.py', { imports: ['import shop'], tests: [{ name: 'test_limit', code: 'self.assertEqual(shop.total(10, 11), 99)' }] }, { signal: stop.signal })).done, undefined);
  const none = (await whole(PY, 'shop.py', { imports: ['import shop'], tests: [{ name: 'test_same', code: 'self.assertEqual(shop.total(2, 3), 6)' }] })).done; assert.deepEqual([none.tests, none.failing, none.text], [[], [], undefined]);
});
test('extra tests: the request holds what is needed and stays short', () => {
  const place = { lang: 'py', beside: 'test_a.py', text: 'x'.repeat(50e3) }, b = extraBrief({ words: ['w'.repeat(9000)], points: ['Refuse zero'], sources: [['a.py', 'def f(): pass']], place, missed: [{ file: 'a.py', line: 3, before: 'a < 1', after: 'a <= 1' }], topics: ['money'] });
  assert.equal(b.effort, 'low'); assert.match(b.text, /line 3: "a < 1" became "a <= 1"/); assert.match(b.text, /half a cent/); assert.ok(b.text.length < 16e3); assert.match(write({ lang: 'py', text: '' }, { imports: [] }, [{ name: 'test_a', code: 'pass' }]), /class MoreTests/);
});
