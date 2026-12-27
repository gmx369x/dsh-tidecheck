// Blind spots: unusual input, repeated calls, programs, and what nobody tried.
import { tempDir } from './temp.js';
import test from 'node:test'; import assert from 'node:assert/strict'; import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, readdirSync, writeFileSync } from 'node:fs'; import { dirname, join } from 'node:path';
import { probes, rowsOf, strangeAnswer, tryPrograms, gapsOf } from '../src/blind.js'; import { answersOf, compare } from '../src/second.js'; import { runCheck } from '../src/run.js'; import { makeEngine } from '../src/engine.js';

const py = { skip: spawnSync('python', ['--version']).status !== 0 }, subprocess = { spawn: async spec => { const c = spawn(spec.argv[0], spec.argv.slice(1), { cwd: spec.cwd, env: { ...process.env, ...spec.env, NODE_TEST_CONTEXT: undefined }, windowsVerbatimArguments: true, windowsHide: true }), out = { stdout: '', stderr: '' }; spec.signal?.addEventListener('abort', () => process.platform === 'win32' ? spawnSync('taskkill', ['/pid', String(c.pid), '/t', '/f']) : c.kill('SIGKILL')); for (const k of ['stdout', 'stderr']) c[k].on('data', d => { out[k] += d; }); return { collected: Object.fromEntries(['stdout', 'stderr'].map(k => [k, { readFrom: () => ({ text: out[k] }) }])), done: new Promise((ok, no) => { c.on('error', no); c.on('close', code => ok({ exitCode: code })); }) }; } };
const run = (k, cwd, ms = 20e3) => runCheck(subprocess, k, { cwd, timeoutMs: ms }), put = files => { const root = tempDir(); for (const [f, t] of Object.entries(files)) { mkdirSync(dirname(join(root, f)), { recursive: true }); writeFileSync(join(root, f), t); } return root; };
const tried = async (files, items, ms) => { const root = put(files), temp = tempDir(), list = probes(items.map(e => ({ inputs: '', verdict: 'yes', ...e }))), got = await answersOf({ root, temp, examples: list, run, ms }); assert.deepEqual(readdirSync(temp), []); return { list, got, by: Object.fromEntries(list.map((p, i) => [`${p.name} ${p.id.split(' ').at(-1)} ${p.kind}`, strangeAnswer(got[i], p)])), rows: rowsOf(list, got).rows }; };

test('blind spots: values that real use brings', py, async () => {
  const code = `def share(total, people): return total / people
def careful(n):
    if not isinstance(n, (int, float)) or n != n: raise ValueError("Please give a number")
    return n
def mean(rows): return sum(r["price"] for r in rows) / len(rows)
def due(day): return day + "!"
def greet(name): return name[0].upper()
`;
  const { by, rows } = await tried({ 'm.py': code }, [{ file: 'm.py', name: 'share', args: [10, 2], expect: 5 }, { file: 'm.py', name: 'careful', args: [3], expect: 3 }, { file: 'm.py', name: 'mean', args: [[{ name: 'a', price: 2 }]], expect: 2 }, { file: 'm.py', name: 'due', args: ['2024-01-31'], expect: '2024-01-31!' }, { file: 'm.py', name: 'greet', args: ['anna'], expect: 'A' }]);
  assert.match(by['share 0 text'], /people will not understand/); assert.match(by['share 1 zero'], /ZeroDivisionError/); assert.match(by['share 0 nan'], /not a number/); assert.equal(by['share 0 zero'], undefined);
  assert.match(by['mean 0 none'], /ZeroDivisionError/); assert.match(by['mean 0.price field'], /KeyError: 'price'/); assert.match(by['due 0 date'], /accepts it and gives "2025-02-30!"/); assert.equal(by['greet 0 people'], undefined);
  assert.ok(Object.entries(by).filter(([k]) => k.startsWith('careful')).every(([, v]) => v === undefined)); const r = rows.find(x => /^share/.test(x.call) && /0/.test(x.says)); assert.ok(r); assert.ok(rows.length <= 6); assert.match(rows.map(x => x.says).join('\n'), /Trouble also with: /);
});
test('blind spots: a second call that differs, and data that is changed on the way', py, async () => {
  const code = 'seen = []\ndef remember(x, to=seen):\n    to.append(x); return len(to)\ndef top(l):\n    l.sort(); return l[-1]\ndef sort_it(l): l.sort()\ndef fine(l): return sorted(l)[-1]\n', js = 'let n = 0; export function next(a) { return a + n++; }\nexport function last(l) { return l.sort()[0]; }\nexport function ok(l) { return [...l].sort()[0]; }\n';
  const { by } = await tried({ 'm.py': code, 'm.mjs': js }, [{ file: 'm.py', name: 'remember', args: ['a'] }, { file: 'm.py', name: 'top', args: [[3, 1]] }, { file: 'm.py', name: 'sort_it', args: [[3, 1]] }, { file: 'm.py', name: 'fine', args: [[3, 1]] }, { file: 'm.mjs', name: 'next', args: [1] }, { file: 'm.mjs', name: 'last', args: [[3, 1]] }, { file: 'm.mjs', name: 'ok', args: [[3, 1]] }]);
  assert.match(by['remember call twice'], /gives 1 the first time and 2 the second time/); assert.match(by['top call twice'], /changes the data/); assert.equal(by['sort_it call twice'], undefined); assert.equal(by['fine call twice'], undefined);
  assert.match(by['next call twice'], /gives 1 the first time and 2 the second time/); assert.match(by['last call twice'], /changes the data/); assert.equal(by['ok call twice'], undefined);
});
test('blind spots: files as other programs write them', py, async () => {
  const code = 'import csv\ndef total(path):\n    with open(path, encoding="utf-8") as f: rows = list(csv.DictReader(f))\n    return sum(float(r["price"]) for r in rows)\ndef first(path):\n    with open(path, encoding="utf-8") as f: return f.read().split("\\n")[1].split(",")[-1]\n';
  const files = { 'in.csv': 'name,price\nCafe,2\nTea,3\n' }, { by, rows } = await tried({ 'm.py': code }, [{ file: 'm.py', name: 'total', args: ['in.csv'], files, expect: 5 }, { file: 'm.py', name: 'first', args: ['in.csv'], files, expect: '2' }]);
  assert.match(by['total 0 semicolon'], /KeyError: 'price'/); assert.match(by['total 0 accent'], /codec can't decode/); assert.equal(by['total 0 head'], undefined); assert.match(by['first 0 semicolon'], /reads it wrongly and gives "Cafe;2"/); assert.match(by['first 0 nothing'], /index out of range/); assert.ok(rows.some(r => /semicolons instead of commas/.test(r.call)));
  const js = 'import { readFileSync } from "node:fs";\nexport function names(file) { return readFileSync(file, "utf8").trim().split("\\n").slice(1).map(l => l.split(",")[1]); }\n';
  const e = { file: 'a.mjs', name: 'names', inputs: 'file', args: ['in.csv'], files, expect: ['2', '3'], verdict: 'yes' }, { twins } = await import('../src/files.js'), root = put({ 'a.mjs': js }), t = await compare(twins([e]), l => answersOf({ root, examples: l, run }));
  assert.deepEqual(t.map(x => [x.twin, x.verdict]), [['mark', 'yes'], ['line', 'yes'], ['windows', 'no']]);
});
test('blind spots: code that never finishes is named, and hides nothing else', py, async () => {
  const { by } = await tried({ 'm.py': 'def down(n):\n    while n != 0: n -= 1\n    return "done"\ndef add(a): return a + 1\n' }, [{ file: 'm.py', name: 'down', args: [3], expect: 'done' }, { file: 'm.py', name: 'add', args: [1], expect: 2 }], 3000);
  assert.equal(by['down 0 nan'], 'never finishes'); assert.match(by['add 0 text'], /can only concatenate/);
});
test('blind spots: the program itself, started without and with wrong input', py, async () => {
  const main = body => `import sys\n${body}\nif __name__ == "__main__": main()\n`, root = put({ 'bad.py': main('def main(): print(int(sys.argv[1]))'), 'good.py': main('def main():\n    if len(sys.argv) < 2 or not sys.argv[1].isdigit(): sys.exit("Please give a number")'), 'asks.py': main('def main(): print(input("n? "), sys.argv)'), 'net.py': main('import socket\ndef main(): print(sys.argv)'), 'x.mjs': 'const a = process.argv[2]; console.log(a.length);\n' }), temp = tempDir();
  const a = await tryPrograms({ root, temp, sources: ['bad.py', 'good.py'], run }); assert.deepEqual(a.tried, ['bad.py', 'good.py']); assert.equal(a.rows.length, 1); assert.equal(a.rows[0].call, 'python bad.py'); assert.match(a.rows[0].says, /IndexError/);
  assert.deepEqual((await tryPrograms({ root, temp, sources: ['asks.py', 'net.py'], run })).tried, []); const j = await tryPrograms({ root, temp, sources: ['x.mjs'], run }); assert.match(j.rows[0].says, /TypeError/); assert.deepEqual(readdirSync(temp), []);
});
test('blind spots: what nobody tried is named with its reason', async () => {
  const root = put({ 'a.py': 'import sys\nclass Cart:\n    def add(self, x):\n        return x\nclass OldError(ValueError):\n    def why(self): return 1\nclass Point:\n    x = 1\ndef one(a): return a\ndef two(a): return a\nif __name__ == "__main__": print(input(), sys.argv)\n', 'b.go': 'package main\n', 'c.py': 'import requests\ndef get(): pass\n', 'd.mjs': 'export class Shop {\n  constructor() {}\n  open(x) { return x; }\n}\n', 'test_a.py': 'def test_x(): pass\n' });
  const g = await gapsOf({ root, sources: ['a.py', 'b.go', 'c.py', 'd.mjs', 'test_a.py', 'gone.py'], items: [{ file: 'a.py', name: 'one' }] });
  assert.deepEqual(g.map(x => x.what), ['Cart', 'two', 'a.py', 'b.go', 'c.py', 'Shop']); assert.match(g[2].why, /waits for input/); assert.ok(g.every(x => x.why));
});
test('whole task: blind spots are on the card as warnings, and cost nothing', py, async () => {
  const root = put({ 'm.py': '', 'test_m.py': 'import unittest\nfrom m import share\nclass T(unittest.TestCase):\n    def test_a(self): self.assertEqual(share(10, 2), 5)\n' }), agent = { session: { id: 's1', header: { cwd: root } }, inbox: { nextStep: [] }, steer: () => assert.fail('nothing to fix') }; let asked = 0, seen;
  const engine = makeEngine({ dir: tempDir(), config: { mistakes: false }, subprocess, ask: async q => (seen = q, 'Allow and run'), think: async b => (asked++, { text: JSON.stringify({ examples: [{ function: 'share', args: [10, 2], expect: 5 }] }), usage: { inputTokens: 1, outputTokens: 1 }, model: 'deepseek-v4-pro' }) });
  await engine.step({ agent, turn: 1, step: 1, messages: [{ id: '1', source: { kind: 'user' }, content: [{ type: 'text', text: 'Share things evenly between a group of people' }] }] }); writeFileSync(join(root, 'm.py'), 'import sys\nclass Group:\n    def size(self): return 1\ndef share(total, people): return total / people\nif __name__ == "__main__": print(share(float(sys.argv[1]), float(sys.argv[2])))\n'); await engine.stopping({ agent, turn: 1, signal: new AbortController().signal });
  const c = engine.cards('s1')[1]; assert.equal(c.state, 'passed'); assert.equal(asked, 1); assert.match(seen.detail, /unusual input/); assert.equal(c.opinion.strange[0].call, 'python m.py'); assert.ok(c.opinion.strange.some(r => /Trouble also with: .*0/.test(r.says))); assert.deepEqual(c.gaps.map(g => g.what), ['Group']);
});
