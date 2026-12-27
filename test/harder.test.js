// The harder tests of 0.4, with real programs and a pretend AI for the second opinion.
import { tempDir } from './temp.js';
import test from 'node:test'; import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'; import { dirname, join } from 'node:path';
import { makeEngine } from '../src/engine.js'; import { topicsOf, cases } from '../src/situations.js';
import { functionsIn, brief, readExamples, agree, judged, answersOf, opinion, sendOnce, callText, codeSays, otherSays, limitsIn } from '../src/second.js'; import { probes, strangeAnswer } from '../src/blind.js';
import { outcome, clean, parts } from '../src/goals.js'; import { runCheck } from '../src/run.js'; import { stronger } from '../src/starter.js';

const noPython = spawnSync('python', ['--version']).status !== 0;
const subprocess = { spawn: async spec => {
  const c = spawn(spec.argv[0], spec.argv.slice(1), { cwd: spec.cwd, env: { ...process.env, ...spec.env, NODE_TEST_CONTEXT: undefined }, windowsVerbatimArguments: true, windowsHide: true, signal: spec.signal }), out = { stdout: '', stderr: '' };
  for (const k of ['stdout', 'stderr']) c[k].on('data', d => { out[k] += d; });
  return { collected: Object.fromEntries(['stdout', 'stderr'].map(k => [k, { readFrom: () => ({ text: out[k] }) }])), done: new Promise((ok, no) => { c.on('error', no); c.on('close', code => ok({ exitCode: code })); }) };
} };

test('situations: by the user\'s words first, then by the code, at most three', () => {
  assert.deepEqual(topicsOf('Write a discount calculator for prices'), ['money', 'numbers']); assert.deepEqual(topicsOf('Say hello'), []);
  assert.deepEqual(topicsOf('', 'exports.add = (a, b) => a + b; import x from "y"; module.exports = { add }'), []);
  assert.equal(topicsOf('invoice due date csv file for a list of names over https', '').length, 3); assert.equal(topicsOf('birthday list', 'price')[0], 'dates');
  assert.match(cases(['money'])[0], /half a cent/); assert.match(cases(['dates'])[0], /29 February/);
});

test('second opinion: sees names and inputs of functions, never their code', () => {
  assert.deepEqual(functionsIn('a.py', 'class A:\n    def m(self): pass\ndef _hidden(x): pass\ndef main(): pass\ndef price(a: float, b=(1, 2)) -> float:\n    """def fake(x)"""\n    secret = 1\n').map(f => `${f.name}(${f.inputs})`), ['price(a: float, b=(1, 2))']);
  const js = "function hidden(q) {}\nexport function one(a, b = 2) { return 'secret'; }\nexport const two = async (x) => x;\nexport const three = 3;\nfunction four(z) {}\nexport { four };\n";
  assert.deepEqual(functionsIn('a.mjs', js).map(f => f.name).sort(), ['four', 'one', 'two']);
  assert.deepEqual(functionsIn('a.cjs', 'const add = (a, b) => a + b;\nfunction sub(a) {}\nmodule.exports = { add, sub };\nexports.mul = (c) => c;').map(f => f.name).sort(), ['add', 'mul', 'sub']);
  assert.deepEqual(functionsIn('a.ts', 'export function f<T>(a: Map<string, T>): T { return a as any }').map(f => f.inputs), ['a: Map<string, T>']);
  const b = brief(['Write a price function'], functionsIn('a.mjs', js)); assert.doesNotMatch(b.text + b.system, /secret|hidden/); assert.match(b.text, /one\(a, b = 2\)/);
});
const F = [{ file: 'a.py', name: 'f', inputs: 'price: float, percent = 3' }];
test('second opinion: only clean data is taken from its answer', () => {
  const text = 'Sure!\n```json\n' + JSON.stringify({ examples: [{ function: 'f', args: [1, 2], expect: 3, why: 'x' }, { function: 'f', args: [1, 2], expect: 4 }, { function: 'other', args: [], expect: 1 }, { function: 'f', args: 'no', expect: 1 }, { function: 'f', args: [1] }, { function: 'f', args: ['x'.repeat(900)], expect: 1 }, { function: 'f', args: [-1], error: true }] }) + '\n```';
  assert.deepEqual(readExamples(text, F).map(e => [e.args, e.expect, e.error]), [[[1, 2], 3, undefined], [[-1], undefined, true]]);
  for (const bad of ['', 'no', '{', '{"examples":5}', '[]']) assert.deepEqual(readExamples(bad, F), []);
});
test('second opinion: compares fairly and stays unsure where it cannot', () => {
  assert.equal(agree(0.1 + 0.2, 0.3), 'yes'); assert.equal(agree(7.51, 7.52), 'no'); assert.equal(agree(7, '7'), 'unsure'); assert.equal(agree(null, 0), 'unsure');
  assert.equal(agree([1, 2], [1, 3]), 'no'); assert.equal(agree([1], [1, 1]), 'no'); assert.equal(agree({ a: 1, b: 2 }, { b: 2, a: 1 }), 'yes'); assert.equal(agree({ a: 1 }, { b: 1 }), 'unsure');
  assert.equal(judged({ error: true }, { error: 'ValueError' }), 'yes'); assert.equal(judged({ error: true }, { value: 1 }), 'no'); assert.equal(judged({ expect: 1 }, { error: 'x' }), 'no'); assert.equal(judged({ expect: 1 }, { odd: true }), 'unsure'); assert.equal(judged({ expect: 1 }, undefined), 'unsure');
  assert.equal(callText({ ...F[0], args: [10.02, 25] }), 'f(price = 10.02, percent = 25)'); assert.equal(codeSays({ got: { value: 7.51 } }), '7.51'); assert.match(otherSays({ error: true }), /refused/);
});
const put = (root, files) => { for (const [f, t] of Object.entries(files)) { mkdirSync(dirname(join(root, f)), { recursive: true }); writeFileSync(join(root, f), t); } };
const answers = async (files, list) => { const root = tempDir(), temp = tempDir(); put(root, files); const got = await answersOf({ root, temp, examples: list, run: (k, cwd) => runCheck(subprocess, k, { cwd, timeoutMs: 20e3 }) }); assert.deepEqual(readdirSync(temp), []); assert.equal(readdirSync(root).length, new Set(Object.keys(files).map(f => f.split('/')[0])).size); return got; };
test('second opinion: calls Python code in a copy', { skip: noPython }, async () => {
  const code = 'import sys, datetime, decimal\nprint("noise")\ndef a(x): return (x, decimal.Decimal("1.5"))\ndef b(x): raise ValueError("no")\ndef c(): return datetime.date(2024, 2, 29)\ndef d(): return object()\ndef e(): return float("nan")\ndef f(): sys.exit(3)\n';
  const got = await answers({ 'm.py': code, 'pkg/__init__.py': '', 'pkg/n.py': 'from .o import two\ndef g(): return two\n', 'pkg/o.py': 'two = 2\n' }, [['a', [1]], ['b', [1]], ['c', []], ['d', []], ['e', []], ['f', []], ['a', []], ['zz', []], ['g', [], 'pkg/n.py']].map(([name, args, file = 'm.py']) => ({ name, args, file })));
  assert.deepEqual(got, [{ value: [1, 1.5] }, { error: 'ValueError: no' }, { value: '2024-02-29' }, { odd: true, ran: true }, { odd: true, ran: true, nan: true }, { error: 'SystemExit: 3' }, { odd: true }, { odd: true }, { value: 2 }]);
});
test('second opinion: calls JavaScript and TypeScript code in a copy', async () => {
  const got = await answers({ 'a b/m.mjs': 'console.log("noise"); export const a = async x => [x, undefined]; export function b() { throw new RangeError("no"); } export const c = () => NaN;', 'c.cjs': 'exports.d = x => ({ x });', 't.ts': 'export const e = (x: number): number => x * 2;', 'bad.mjs': 'export const f = ;' }, [['a', [1], 'a b/m.mjs'], ['b', [], 'a b/m.mjs'], ['c', [], 'a b/m.mjs'], ['d', [4], 'c.cjs'], ['e', [4], 't.ts'], ['f', [], 'bad.mjs']].map(([name, args, file]) => ({ name, args, file })));
  assert.deepEqual(got, [{ value: [1, null] }, { error: 'RangeError: no' }, { odd: true, ran: true, nan: true }, { value: { x: 4 } }, { value: 8 }, { odd: true }]);
});
test('second opinion: only a difference it confirms counts', async () => {
  const say = (...e) => JSON.stringify({ examples: e.map(([args, expect]) => ({ function: 'f', args, expect })) }), asked = [];
  const go = (first, second) => opinion({ words: ['x'], functions: F, answers: async l => l.map(e => ({ value: e.args[0] })), think: async b => { asked.push(b.text); return asked.length % 2 ? first : second; } });
  assert.deepEqual((await go(say([[1], 1], [[2], 9], [[3], 8]), say([[2], 9], [[3], 3]))).map(e => [e.args[0], e.verdict]), [[1, 'yes'], [2, 'no']]);
  assert.doesNotMatch(asked[1], /"expect"|"value"/); assert.equal(await go('nonsense', ''), undefined);
});

test('points: a test that also passes on empty code covers nothing', () => {
  const tests = new Map([['t.py', 'def test_a(self): pass\ndef test_b(self): pass']]), results = [{ id: 'test', status: 'passed' }], of = failed => outcome([{ text: '1', test: 'test_a' }, { text: '2', test: 'T.test_b' }], { tests, results, failed }).map(p => [p.state, p.easy]);
  assert.deepEqual(of(['test_b']), [['open', true], ['tested', undefined]]); assert.deepEqual(of(undefined), [['tested', undefined], ['tested', undefined]]);
});
test('the request for better tests names each mistake, and keeps tests that are not DeepSeek\'s', () => {
  const m = { noticed: 1, total: 3, missed: [{ file: 'a.py', line: 4, before: 'if a < 1:', after: 'if a <= 1:' }] }, text = stronger({ mistakes: m, own: true, topics: ['money'] });
  assert.match(text, /a\.py, line 4: `if a < 1:` became `if a <= 1:`/); assert.match(text, /Do not change or remove/); assert.match(text, /half a cent/); assert.doesNotMatch(stronger({ empty: { noticed: 0, total: 2 } }), /undefined|small mistakes/);
});

// Whole tasks. `opinions` are the answers of the pretend second AI, `choose` is what the user clicks.
const CODE = right => `def final_price(price, percent):\n    if price < 0 or percent > 100:\n        raise ValueError("no")\n    ${right ? 'from decimal import Decimal, ROUND_HALF_UP\n    return float((Decimal(str(price)) * (100 - Decimal(str(percent))) / 100).quantize(Decimal("0.01"), ROUND_HALF_UP))' : 'return round(price * (1 - percent / 100), 2)'}\n`;
const TEST = more => `import unittest\nfrom discount import final_price\nclass T(unittest.TestCase):\n    def test_normal(self): self.assertEqual(final_price(100, 25), 75)\n${more ? '    def test_limits(self):\n        self.assertEqual(final_price(0, 100), 0)\n        self.assertEqual(final_price(1, 100), 0)\n        self.assertEqual(final_price(50, 0), 50)\n        for bad in [(-0.01, 5), (5, 100.5), (5, 101)]:\n            with self.assertRaises(ValueError): final_price(*bad)\n' : ''}`;
const EX = (expect, args = [10.02, 25]) => JSON.stringify({ examples: [{ function: 'final_price', args: [80, 50], expect: 40, why: 'Half' }, { function: 'final_price', args, expect, why: 'Half a cent rounds up' }], rounding: false });
function world({ slow = () => false, thinkMs, opinions = [], choose = 'other', config = {}, allow = 'Allow and run' } = {}) {
  const root = tempDir(), w = { root, asked: [], steers: [], logs: [], thoughts: [], seen: [] }, session = { id: 's1', header: { cwd: root } }; let turn = 0, id = 0;
  put(root, { 'discount.py': '', 'test_discount.py': TEST(false) });
  w.agent = { session, inbox: { nextStep: [] }, steer: m => w.steers.push(m.content[0].text) };
  w.engine = makeEngine({ dir: tempDir(), config, thinkMs, log: t => w.logs.push(t), subprocess,
    ask: async q => { w.asked.push(q); if (!q.questions) return typeof allow === 'function' ? allow(q) : allow; return q.questions.map(x => choose && x.options[{ code: 0, other: 1, unsure: 2 }[choose]]); },
    think: async b => { w.thoughts.push(b.text); w.efforts = [...w.efforts ?? [], b.effort]; if (slow(w.thoughts.length)) { w.held = b.signal; await new Promise(() => {}); } if (opinions instanceof Error) throw opinions; return { text: opinions[Math.min(w.thoughts.length, opinions.length) - 1] ?? '', usage: { inputTokens: 1000, outputTokens: 5000 }, model: 'deepseek-v4-pro' }; } });
  w.begin = text => w.engine.step({ agent: w.agent, turn: ++turn, step: 1, messages: [{ id: String(id++), source: { kind: 'user' }, content: [{ type: 'text', text }] }] });
  w.next = () => w.engine.step({ agent: w.agent, turn, step: 2, messages: [] });
  w.stop = () => w.engine.stopping({ agent: w.agent, turn, signal: new AbortController().signal }); w.card = () => w.engine.cards('s1')[turn]; w.turn = () => turn;
  w.put = files => put(root, files); return w;
}
const TASK = 'Write a function that takes a price and a discount in percent and returns the final price, rounded to the cent.';
const py = { skip: noPython };
test('whole task: the wrong rounding is found, the user decides, DeepSeek fixes it, and it is checked again', py, async () => {
  const w = world({ opinions: [EX(7.52)] }); await w.begin(TASK); w.put({ 'discount.py': CODE(false) }); await w.stop();
  assert.match(w.asked[0].detail, /Mistake test/); assert.match(w.asked[0].detail, /Second opinion/);
  const q = w.asked[1].questions[0]; assert.match(q.question, /final_price\(price = 10\.02, percent = 25\): which answer is right/); assert.deepEqual(q.options, ['The code: 7.51', 'The second opinion: 7.52', 'Not sure']);
  assert.equal(w.steers.length, 1); assert.match(w.steers[0], /must give 7\.52\. The code gives 7\.51/); assert.match(w.steers[0], /small mistakes/); assert.equal(w.card().state, 'writing'); assert.equal(w.thoughts.length, 3, 'points, second opinion, extra tests');
  assert.ok(w.engine.usageOf('s1').dollars > .01);
  await w.next(); w.put({ 'discount.py': CODE(true), 'test_discount.py': TEST(true) }); await w.stop();
  const c = w.card(); assert.equal(c.state, 'passed'); assert.equal(w.steers.length, 1); assert.equal(w.asked.length, 2); assert.equal(w.thoughts.length, 3);
  assert.ok(c.opinion.items.every(e => e.verdict === 'yes')); assert.ok(c.mistakes.noticed >= c.mistakes.total * .7, `${c.mistakes.noticed} of ${c.mistakes.total}`); assert.deepEqual(w.logs, []);
  assert.deepEqual(readdirSync(w.root).filter(f => /tidecheck/.test(f)), []);
});
test('whole task: DeepSeek ignores the decision, so it says Failed', py, async () => {
  const w = world({ opinions: [EX(7.52)] }); await w.begin(TASK); w.put({ 'discount.py': CODE(false) }); await w.stop(); await w.next(); await w.stop();
  assert.equal(w.card().state, 'failed'); assert.match(w.card().note, /You chose 7\.52/); assert.equal(w.steers.length, 1);
});
test('whole task: the code is right, or nobody is sure', py, async () => {
  const a = world({ opinions: [EX(7.52)], choose: 'code', config: { mistakes: false } }); await a.begin(TASK); a.put({ 'discount.py': CODE(false) }); await a.stop(); assert.equal(a.card().state, 'passed'); assert.equal(a.steers.length, 0);
  const b = world({ opinions: [EX(7.52)], choose: 'unsure', config: { mistakes: false } }); await b.begin(TASK); b.put({ 'discount.py': CODE(false) }); await b.stop(); assert.equal(b.card().state, 'partly'); assert.equal(b.engine.accept('s1', b.turn()).state, 'partly');
  const again = await b.engine.checkNow(b.agent, { turn: b.turn() }); assert.equal(b.asked.filter(q => q.questions).length, 2); assert.equal(again.state, 'partly'); assert.equal(b.thoughts.length, 2);
});
test('whole task: agreement asks nothing, and the second request is not needed', py, async () => {
  const w = world({ opinions: [EX(7.52)], config: { mistakes: false } }); await w.begin(TASK); w.put({ 'discount.py': CODE(true) }); await w.stop();
  assert.equal(w.card().state, 'passed'); assert.equal(w.asked.length, 1); assert.equal(w.thoughts.length, 1); assert.equal(w.card().opinion.items.length, 2);
});
test('whole task: a broken or silent second opinion changes nothing', py, async () => {
  for (const [opinions, state] of [[new Error('no network'), 'error'], [['nonsense'], 'none']]) { const w = world({ opinions, config: { mistakes: false } }); await w.begin(TASK); w.put({ 'discount.py': CODE(false) }); await w.stop(); assert.equal(w.card().state, 'passed'); assert.deepEqual(w.card().opinion.items, []); assert.equal(w.card().opinion.state, state); assert.equal(w.thoughts.length, 1); }
});
test('whole task: switched off, or not allowed, the project\'s own checks still run', py, async () => {
  const off = world({ config: { mistakes: false, second: false } }); await off.begin(TASK); off.put({ 'discount.py': CODE(false) }); await off.stop();
  assert.equal(off.card().state, 'passed'); assert.doesNotMatch(off.asked[0].detail, /Mistake test|Second opinion/); assert.equal(off.thoughts.length, 0);
  let n = 0; const w = world({ allow: () => n++ ? 'Not now' : 'Allow and run', config: { mistakes: false }, opinions: [EX(7.52)], choose: 'code' }); w.engine.limits.steps = 99;
  await w.begin(TASK); w.put({ 'discount.py': CODE(false) }); await w.stop(); assert.equal(w.asked.length, 2); assert.equal(w.card().state, 'passed');
});
test('whole task: a project that was allowed before is asked only about the new parts', py, async () => {
  const w = world({ config: { mistakes: false }, opinions: [EX(7.52)], allow: q => /harder/.test(q.question) ? 'Not now' : 'Allow and run' });
  await w.begin(TASK); await w.engine.checkNow(w.agent, { turn: 1 }); assert.equal(w.asked.length, 1);
  w.put({ 'discount.py': CODE(false) }); await w.stop(); assert.match(w.asked[1].question, /harder/); assert.equal(w.card().state, 'passed'); assert.equal(w.thoughts.length, 0);
  await w.begin('And now with a second number'); w.put({ 'discount.py': CODE(false) + '\n' }); await w.stop(); assert.equal(w.asked.length, 2); assert.equal(w.card().state, 'passed');
});

test('situations: a new folder for the code is not a task about files', () => {
  assert.ok(!topicsOf('In a new folder called invoice-total, write a module that returns the total price').includes('files'));
  assert.ok(!topicsOf('Write it in a file called sum.py').includes('files')); assert.ok(topicsOf('In a new folder called tool, read a CSV file').includes('files')); assert.ok(topicsOf('Rename the files in a folder').includes('files'));
});
test('second opinion: for money, one example must really end in half a cent', async () => {
  const e = (args, expect, exact) => ({ function: 'f', args, expect, exact }), say = (list, more = {}) => JSON.stringify({ examples: list, ...more });
  assert.deepEqual(readExamples(say([e([1], 2.51, '2.505'), e([2], 0.07, '0.0665'), e([3], 2.52, '2.515'), e([4], 9, '2.505'), e([5], [1, 0.15], 0.145)]), F).map(x => !!x.half), [true, false, false, false, true]);
  const go = async (money, ...replies) => { const asked = []; const list = await opinion({ words: ['x'], functions: F, money, answers: async l => l.map(x => ({ value: x.expect })), think: async b => { asked.push(b); return replies[asked.length - 1]; } }); return [asked.length, list.length, asked]; };
  const plain = e([1], 5), half = e([10.02], 2.51, '2.505');
  assert.deepEqual((await go(true, say([plain]), say([half]))).slice(0, 2), [2, 2]); assert.deepEqual((await go(true, say([plain, half]))).slice(0, 2), [1, 2]);
  assert.deepEqual((await go(true, say([plain], { rounding: false }))).slice(0, 2), [1, 1]); assert.deepEqual((await go(true, say([plain]), 'nonsense')).slice(0, 2), [2, 1]);
  const [n, , asked] = await go(false, say([plain])); assert.equal(n, 1); assert.doesNotMatch(asked[0].system, /"exact"/);
});
test('points: several things need several tests', () => {
  const text = 'Negative price, quantity below 1, and percent outside 0..100 each raise a clear ValueError';
  assert.deepEqual([text, 'Rejects zero people and negative amounts with a clear error', 'Rejects text and shows a clear error', 'Returns subtotal, discount, tax and total', 'Shows a clear error for text'].map(parts), [3, 2, 1, 1, 1]);
  const tests = new Map([['t.py', ['a', 'b', 'c'].map(n => `def test_${n}(self): pass`).join('\n')]]), of = (names, failed) => { const [p] = outcome(clean([{ text, tests: names }]), { tests, results: [{ id: 'test', status: 'passed' }], failed }); return [p.state, p.parts ?? p.easy]; };
  assert.deepEqual(of(['test_a']), ['open', 3]); assert.deepEqual(of(['test_a', 'test_b', 'test_c']), ['tested', undefined]); assert.deepEqual(of(['test_a', 'test_b', 'test_x']), ['open', undefined]); assert.deepEqual(of(['test_a', 'test_b', 'test_c'], ['test_a']), ['open', true]);
});

test('whole task: a second opinion that takes too long is stopped, and the card says so', py, async () => {
  const run = async options => { const keep = setInterval(() => {}, 50), w = world({ thinkMs: 300, config: { mistakes: false }, ...options }); await w.begin(TASK); w.put({ 'discount.py': CODE(false) }); await w.stop(); clearInterval(keep); return w; };
  const a = await run({ slow: () => true }); assert.equal(a.card().state, 'passed'); assert.equal(a.card().opinion.state, 'late'); assert.deepEqual(a.card().opinion.items, []); assert.equal(a.held.aborted, true);
  const again = await a.engine.checkNow(a.agent, { turn: a.turn() }); assert.equal(again.opinion.state, 'late');
  // The answers that differ could not be checked a second time, so nobody is asked about them.
  const b = await run({ slow: n => n === 2, thinkMs: 4000, opinions: [EX(7.52)] }); assert.equal(b.card().opinion.state, 'late'); assert.deepEqual(b.card().opinion.items.map(e => e.verdict), ['yes']); assert.equal(b.asked.length, 1); assert.deepEqual(b.efforts, ['low', undefined]);
});

test('second opinion: every way a request can end', async () => {
  const llm = (...ends) => { const sent = []; return { sent, stream: async function* (o) { sent.push(o); const end = ends[sent.length - 1]; if (end.kind === 'stop' || end.kind === 'max-tokens') { yield { type: 'text-delta', text: '{"a"' }; yield { type: 'text-delta', text: ':1}' }; yield { type: 'usage', usage: { outputTokens: 5 } }; } else if (end.failure?.code === 'INVALID_REQUEST') yield { type: 'usage', usage: { inputTokens: 0, outputTokens: 0 } }; yield { type: 'finish', reason: end }; } }; };
  const go = async (l, effort = 'low') => { const logs = [], r = await sendOnce(l, { provider: 'p', model: 'm', system: 's', text: 't', effort }, x => logs.push(x)); return [r.text, r.failed, r.usage?.outputTokens, logs.length]; };
  const ok = llm({ kind: 'stop' }); assert.deepEqual(await go(ok), ['{"a":1}', false, 5, 0]); assert.equal(ok.sent[0].reasoningEffort, 'low'); assert.equal(ok.sent[0].sessionId, undefined);
  const old = llm({ kind: 'error', failure: { code: 'UNSUPPORTED_REASONING_EFFORT' } }, { kind: 'stop' }); assert.deepEqual(await go(old), ['{"a":1}', false, 5, 0]); assert.equal('reasoningEffort' in old.sent[1], false);
  const short = llm({ kind: 'error', failure: { code: 'UNSUPPORTED_REASONING_EFFORT' } }, { kind: 'error', failure: { code: 'INVALID_REQUEST' } }, { kind: 'stop' }); assert.deepEqual(await go(short), ['{"a":1}', false, 5, 0]); assert.deepEqual(short.sent.map(o => [o.maxTokens, o.reasoningEffort]), [[16000, 'low'], [16000, undefined], [undefined, undefined]]);
  const never = llm({ kind: 'error', failure: { code: 'INVALID_REQUEST' } }, { kind: 'error', failure: { code: 'INVALID_REQUEST' } }); assert.deepEqual(await go(never), ['', true, 0, 1]); assert.equal(never.sent.length, 2);
  const down = llm({ kind: 'error', failure: { code: 'NETWORK' } }); assert.deepEqual(await go(down), ['', true, undefined, 1]); assert.equal(down.sent.length, 1);
  assert.deepEqual(await go(llm({ kind: 'max-tokens' })), ['', true, 5, 1]); assert.deepEqual(await go(llm({ kind: 'aborted' }), undefined), ['', true, undefined, 1]);
});

// 0.4.3: every rule, both sides of a limit, and strange input.
const POINTS = ['The first 100 units cost the normal price', 'Every unit above 100 costs 20% more', 'A negative number is refused', 'It prints a help text'];
test('second opinion: limits are read from the words', () => {
  assert.deepEqual(limitsIn('The first 100 units, 20% off at least 1,500.50, or 18 or older'), [100, 1500.5, 18]); assert.deepEqual(limitsIn('Add 2 and 3. Write 5 tests.'), []); assert.equal(limitsIn('above 1 above 2 above 3 above 4').length, 3);
});
test('second opinion: gets the points as a checklist, asks once more for what is missing, and names what stays out', async () => {
  const e = (args, expect, rules, more) => ({ function: 'f', args, expect, rules, ...more }), say = (list, more = {}) => JSON.stringify({ examples: list, ...more });
  const go = async (...replies) => { const asked = []; const list = await opinion({ words: ['the first 100 units'], points: POINTS, functions: F, answers: async l => l.map(x => x.error ? { error: 'ValueError: no' } : { value: x.expect }), think: async b => { asked.push(b); return replies[asked.length - 1] ?? ''; } }); return { asked, list }; };
  const a = await go(say([e([50], 50, [1])], { cannot: [4] }), say([e([100], 100, [1]), e([101], 101.2, [2]), e([-1], undefined, [3], { error: true }), e([7], 7, [1])]));
  assert.equal(a.asked.length, 2); assert.match(a.asked[0].text, /Checklist:\n1\. The first 100/); assert.match(a.asked[0].system, /always work out the answer from the user's own words/); assert.match(a.asked[0].system, /up to 8 examples/);
  assert.match(a.asked[1].text, /point 2 [\s\S]*point 3 [\s\S]*limit 100/); assert.doesNotMatch(a.asked[1].text, /- point [14] /); assert.equal(a.asked[1].effort, 'low');
  assert.deepEqual(a.list.map(x => x.args[0]), [50, 100, 101, -1]); assert.deepEqual(a.list.rules, { total: 4, missed: [{ text: POINTS[3], cannot: true }] });
  const b = await go(say([e([100], 100, [1]), e([101], 101.2, [2]), e([-1], undefined, [3, 4], { error: true })])); assert.equal(b.asked.length, 1); assert.deepEqual(b.list.rules.missed, []);
  const c = await go(say([e([50], 50, [1, 99, 'x'])]), 'nonsense'); assert.equal(c.asked.length, 2); assert.equal(c.list.rules.missed.length, 3);
});
test('strange input: only confusing errors and accepted nonsense are named', py, async () => {
  const items = [{ file: 'm.py', name: 'f', inputs: 'units, price', args: [100, 2], verdict: 'yes' }, { file: 'm.py', name: 'g', inputs: 'x', args: [3], verdict: 'yes' }, { file: 'm.py', name: 'h', inputs: 'x', args: [1], verdict: 'no' }], odd = probes(items).filter(p => p.kind === 'text');
  assert.deepEqual(odd.map(o => [o.name, o.args]), [['f', ['abc', 2]], ['f', [100, 'abc']], ['g', ['abc']]]);
  const got = await answers({ 'm.py': 'from decimal import Decimal\ndef f(units, price):\n    if not isinstance(price, (int, float)): raise TypeError("Price must be a number")\n    return Decimal(str(units)) * price\ndef g(x): return x * 2\n' }, odd), says = got.map((g, i) => strangeAnswer(g, odd[i]));
  assert.match(says[0], /people will not understand: InvalidOperation/); assert.equal(says[1], undefined); assert.equal(says[2], 'accepts it and gives "abcabc"');
  assert.equal(strangeAnswer({ odd: true }), undefined); assert.match(strangeAnswer({ odd: true, ran: true }), /no usable answer/); assert.equal(strangeAnswer({ value: null }), undefined);
});
test('whole task: without numbers nothing is claimed about rules, and strange input is on the card, and change nothing about the result', py, async () => {
  const w = world({ opinions: [EX(7.52)], config: { mistakes: false } }); await w.begin(TASK); w.engine.points(w.agent, [{ text: '25% off 100 is 75', test: 'test_normal' }]); w.put({ 'discount.py': CODE(true) }); await w.stop();
  const { opinion: o, state } = w.card(); assert.equal(state, 'passed'); assert.equal(o.rules, undefined); assert.equal(w.thoughts.length, 2); assert.match(o.strange[0].call, /price = "abc"/); assert.match(o.strange[0].says, /people will not understand/);
});
test('whole task: the card names a rule that was not tried', py, async () => {
  const tagged = JSON.stringify({ examples: JSON.parse(EX(7.52)).examples.map(e => ({ ...e, rules: [1] })) });
  const w = world({ opinions: [tagged], config: { mistakes: false } }); await w.begin(TASK); w.engine.points(w.agent, [{ text: '25% off 100 is 75', test: 'test_normal' }, { text: 'It has a help text', test: 'test_normal' }]); w.put({ 'discount.py': CODE(true) }); await w.stop();
  assert.deepEqual(w.card().opinion.rules, { total: 2, missed: [{ text: 'It has a help text' }] });
});
test('second opinion: a refusal counts only if the code accepts the same input put right', async () => {
  const { compare } = await import('../src/second.js'), F2 = [{ file: 'a.py', name: 'f', inputs: 'rows' }, { file: 'a.py', name: 'g', inputs: 'n' }];
  // This code knows only records with "salary". Everything else stops it, also input that is fine for the user.
  const code = async list => list.map(e => e.name === 'g' ? (e.args[0] < 0 ? { error: 'ValueError: no' } : { value: e.args[0] }) : e.args[0].every(r => typeof r === 'object' && 'salary' in r) ? (e.args[0].some(r => r.salary < 0) ? { error: 'ValueError: negative' } : { value: 1 }) : { error: 'KeyError: salary' });
  const read = readExamples(JSON.stringify({ examples: [{ function: 'f', args: [[{ pay: -1 }]], error: true, fine: [[{ pay: 1 }]] }, { function: 'f', args: [[{ salary: -1 }]], error: true, fine: [[{ salary: 1 }]] }, { function: 'g', args: [-1], error: true }, { function: 'g', args: [2], expect: 2 }, { function: 'g', args: [-2], error: true, fine: [-2] }] }), F2);
  assert.deepEqual(read.map(e => 'fine' in e), [true, true, false, false, false]); assert.deepEqual((await compare(read, code)).map(e => e.verdict), ['unsure', 'yes', 'yes', 'yes', 'yes']);
  assert.deepEqual((await compare(read.slice(2, 3), code)).map(e => e.verdict), ['unsure'], 'nothing shows that this function works at all'); assert.equal((await compare([{ ...F2[1], args: [5], error: true }], code))[0].verdict, 'no');
  assert.match(brief(['x'], F2).system, /"fine"/);
});
test('points: "all tests pass" is shown by the tests themselves, a mixed point is not', async () => {
  const { wholeSuite } = await import('../src/goals.js'); for (const t of ['The full unittest suite passes', 'All tests pass.', 'The project’s existing tests still pass without errors', 'pytest is green']) assert.ok(wholeSuite(t), t);
  for (const t of ['All tests pass and 2.675 rounds to 2.68', 'No tests pass', 'The full suite exists', 'Tests for rounding pass', 'Every payment passes', '']) assert.ok(!wholeSuite(t), t);
  const p = [{ text: 'The full unittest suite passes', test: 'unittest' }, { text: 'Rounds half a cent up' }], tests = new Map([['test_a.py', 'def test_a(self): pass']]), r = s => outcome(p, { tests, results: [{ id: 'test', status: s }] }).map(x => x.state);
  assert.deepEqual(r('passed'), ['tested', 'open']); assert.deepEqual(r('failed'), ['open', 'open']); assert.equal(outcome(p, { tests, results: [] })[0].state, 'open');
});
