import { tempDir } from './temp.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { makeEngine } from '../src/engine.js';
import { decide } from '../src/decide.js';

// A small stand-in for the app: `outcomes` are the results of each run, in order.
function world({ outcomes = [0], answer = 'Allow and run', files = {}, script = 'node --test', config = {}, hang = false } = {}) {
  const root = tempDir();
  const put = (f, t) => { mkdirSync(join(root, f, '..'), { recursive: true }); writeFileSync(join(root, f), t); };
  if (script) put('package.json', JSON.stringify({ scripts: { test: script } }));
  for (const [f, t] of Object.entries(files)) put(f, t);
  const w = { root, dir: tempDir(), put, asked: [], steers: [], logs: [], specs: [], runs: 0, clock: 1e12 };
  const session = { id: 's1', header: { cwd: root } };
  w.agent = { session, inbox: { nextStep: [] }, steer: m => w.steers.push(m) };
  w.engine = makeEngine({
    dir: w.dir, config: { mistakes: false, ...config }, now: () => w.clock, log: t => w.logs.push(t),
    ask: async q => { w.asked.push(q); if (w.reply) return w.reply(q); if (answer instanceof Error) throw answer; return answer; },
    subprocess: { spawn: spec => { w.specs.push(spec);
      const o = outcomes[Math.min(w.runs++, outcomes.length - 1)];
      if (o instanceof Error) throw o;
      const code = typeof o === 'object' ? o.code : o, text = typeof o === 'object' ? o.text : code ? `wrong ${w.runs}` : 'ok';
      const done = hang ? new Promise(r => spec.signal.addEventListener('abort', () => r({ exitCode: null }))) : Promise.resolve({ exitCode: code });
      return { done, collected: { stdout: { readFrom: () => ({ text }) } } };
    } },
  });
  let turn = 0;
  w.begin = (kind = 'user') => { turn++; return w.engine.step({ agent: w.agent, turn, step: 1, messages: [{ source: { kind } }] }); };
  w.next = step => w.engine.step({ agent: w.agent, turn, step, messages: [] });
  w.stop = signal => w.engine.stopping({ agent: w.agent, turn, signal: signal ?? new AbortController().signal });
  w.card = (t = turn) => w.engine.cards('s1')[t];
  return w;
}

test('an ordinary chat runs nothing and shows nothing', async () => {
  const w = world(); await w.begin(); await w.stop();
  assert.equal(w.runs, 0); assert.equal(w.asked.length, 0); assert.equal(w.card(), undefined);
});
test('a change to a text file only runs nothing', async () => {
  const w = world(); await w.begin(); w.put('notes.md', 'x'); await w.stop(); assert.equal(w.runs, 0);
});
test('asks once, shows the exact command and what is behind it, then passes', async () => {
  const w = world(); await w.begin(); w.put('a.js', '1'); await w.stop();
  assert.equal(w.asked.length, 1); assert.match(w.asked[0].detail, /npm test/); assert.match(w.asked[0].detail, /node --test/);
  assert.equal(w.card().state, 'passed'); assert.equal(w.steers.length, 0);
  await w.begin(); w.put('a.js', '22'); await w.stop();
  assert.equal(w.asked.length, 1); assert.equal(w.runs, 2);
});
test('asks again when DeepSeek changes the test command', async () => {
  const w = world(); await w.begin(); w.put('a.js', '1'); await w.stop();
  await w.begin(); w.put('package.json', JSON.stringify({ scripts: { test: 'del everything' } })); await w.stop();
  assert.equal(w.asked.length, 2); assert.match(w.asked[1].detail, /del everything/);
});
test('"Not now" runs nothing, says so, and is not asked again in this chat', async () => {
  const w = world({ answer: 'Not now' }); await w.begin(); w.put('a.js', '1'); await w.stop();
  assert.equal(w.runs, 0); assert.equal(w.card().state, 'unverified');
  await w.begin(); w.put('a.js', '22'); await w.stop(); assert.equal(w.asked.length, 1);
});
test('nobody there to answer means not verified, and not a fault', async () => {
  const w = world({ answer: new Error('NO_PROVIDER') }); await w.begin(); w.put('a.js', '1'); await w.stop();
  assert.equal(w.runs, 0); assert.equal(w.card().state, 'unverified'); assert.equal(w.logs.length, 0);
});
test('fail, fix, pass', async () => {
  const w = world({ outcomes: [1, 0] }); await w.begin(); w.put('a.js', '1'); await w.stop();
  assert.equal(w.card().state, 'fixing'); assert.equal(w.steers.length, 1);
  assert.notEqual(w.steers[0].source.kind, 'user');
  w.put('a.js', '22'); await w.stop();
  assert.equal(w.card().state, 'passed'); assert.equal(w.card().fixes, 1);
});
test('stops after two fixes and says Failed', async () => {
  const w = world({ outcomes: [{ code: 1, text: 'one' }, { code: 1, text: 'two' }, { code: 1, text: 'three' }] });
  await w.begin(); for (const t of ['1', '22', '333']) { w.put('a.js', t); await w.stop(); }
  assert.equal(w.steers.length, 2); assert.equal(w.card().state, 'failed');
});
test('DeepSeek answers without changing anything: Failed, and no new run', async () => {
  const w = world({ outcomes: [1] }); await w.begin(); w.put('a.js', '1'); await w.stop(); await w.stop();
  assert.equal(w.runs, 1); assert.equal(w.card().state, 'failed'); assert.equal(w.steers.length, 1);
});
test('a failure that is older than the task is shown and not sent back', async () => {
  const w = world({ outcomes: [{ code: 1, text: 'old trouble' }] });
  await w.begin(); w.put('a.js', '1'); await w.stop(); await w.stop();
  await w.begin(); w.put('b.js', '1'); await w.stop();
  assert.equal(w.steers.length, 1); assert.equal(w.card().state, 'failed'); assert.equal(w.card().results[0].older, true);
});
test('a deleted test means Partly checked until the user accepts it', async () => {
  const w = world({ files: { 'a.test.js': "test('x',()=>assert(1))" } });
  await w.begin(); rmSync(join(w.root, 'a.test.js')); await w.stop();
  assert.equal(w.card().state, 'partly'); assert.equal(w.card().weak[0].why, 'deleted');
  w.engine.accept('s1', 1); assert.equal(w.card().state, 'passed'); assert.equal(w.card().accepted, true);
});
test('Accept cannot turn a failure into Passed', async () => {
  const w = world({ outcomes: [1] }); await w.begin(); w.put('a.js', '1'); await w.stop(); await w.stop();
  w.engine.accept('s1', 1); assert.equal(w.card().state, 'failed');
});
test('no checks in the project: Not verified', async () => {
  const w = world({ script: null }); await w.begin(); w.put('a.js', '1'); await w.stop();
  assert.equal(w.card().state, 'unverified'); assert.match(w.card().note, /no checks/i);
});
test('Stop during a check: ends at once, nothing is sent back', async () => {
  const w = world({ hang: true }), c = new AbortController(); await w.begin(); w.put('a.js', '1');
  setTimeout(() => c.abort(), 50); const t = Date.now(); await w.stop(c.signal);
  assert.ok(Date.now() - t < 2000); assert.equal(w.steers.length, 0); assert.equal(w.card().state, 'unverified');
});
test('a new message from the user stops a running check', async () => {
  const w = world({ hang: true }); await w.begin(); w.put('a.js', '1');
  setTimeout(() => w.engine.interrupt(w.agent, { source: { kind: 'user' } }), 50); await w.stop();
  assert.equal(w.steers.length, 0); assert.equal(w.card().state, 'unverified');
});
test('waits when another plugin already sent the turn back', async () => {
  const w = world(); await w.begin(); w.put('a.js', '1'); w.agent.inbox.nextStep = [{}]; await w.stop(); assert.equal(w.runs, 0);
  w.agent.inbox.nextStep = []; await w.stop(); assert.equal(w.card().state, 'passed');
});
test('pauses at the step limit, over rounds that another plugin starts', async () => {
  const w = world({ config: { steps: 3 } });
  assert.equal(await w.begin(), undefined); assert.equal(await w.next(2), undefined);
  assert.equal(await w.begin('deep-ptc'), undefined);
  assert.equal(await w.next(2), 'pause'); assert.equal(w.card().state, 'paused');
  assert.equal(await w.begin('deep-ptc'), 'pause');
  assert.equal(await w.begin('user'), undefined);
});
test('time spent waiting for the user does not count', async () => {
  const w = world({ config: { minutes: 30 } }); await w.begin();
  const back = w.engine.waiting(w.agent); w.clock += 60 * 60e3; back();
  assert.equal(await w.next(2), undefined); w.clock += 31 * 60e3; assert.equal(await w.next(3), 'pause');
});
test('pauses at the cost limit', async () => {
  const w = world({ config: { dollars: 0.1 } }); await w.begin();
  w.engine.used(w.agent.session, { inputTokens: 1e6, outputTokens: 0, cacheReadTokens: 0 }, 'deepseek-flash');
  assert.equal(await w.next(2), 'pause'); assert.match(w.card().note, /AI credit/);
});
test('helpers of the main chat are left alone', async () => {
  const w = world({ config: { steps: 1 } }); w.agent.session.header.origin = 'subagent';
  await w.begin(); w.put('a.js', '1'); await w.stop(); assert.equal(await w.next(2), undefined); assert.equal(w.runs, 0);
});
test('a fault inside TideCheck ends the chat normally and says Not verified', async () => {
  const w = world(); await w.begin(); w.put('a.js', '1');
  Object.defineProperty(w.agent, 'inbox', { get() { throw new Error('boom'); } });
  assert.equal(await w.stop(), undefined); assert.equal(w.logs.length, 1); assert.equal(w.card().state, 'unverified');
});
test('/check runs now, never sends anything back, and explains itself', async () => {
  const w = world({ outcomes: [1] }); const r = await w.engine.checkNow(w.agent);
  assert.equal(r.state, 'failed'); assert.equal(w.steers.length, 0);
});
test('decide: an older failure is not sent back', () => {
  const r = { id: 'test', label: 'T', status: 'failed', output: 'x', signature: 's', older: true };
  const d = decide({ results: [r], weak: [], rounds: 0, maxFixes: 2 }); assert.equal(d.state, 'failed'); assert.equal(d.steer, undefined);
});
test('Run again cannot wash away weakened tests', async () => {
  const w = world({ files: { 'a.test.js': "test('x',()=>assert(1))" } });
  await w.begin(); rmSync(join(w.root, 'a.test.js')); await w.stop();
  await w.engine.checkNow(w.agent, { turn: 1 }); assert.equal(w.card().state, 'partly'); assert.equal(w.card().weak.length, 1);
  await w.begin(); await w.engine.checkNow(w.agent, { turn: 1 }); assert.equal(w.card(1).state, 'partly');
  w.engine.accept('s1', 1); await w.engine.checkNow(w.agent, { turn: 1 }); assert.equal(w.card(1).state, 'passed');
});
test('Run again sees that a test was restored', async () => {
  const text = "test('x',()=>assert(1))", w = world({ files: { 'a.test.js': text } });
  await w.begin(); rmSync(join(w.root, 'a.test.js')); await w.stop(); w.put('a.test.js', text);
  await w.engine.checkNow(w.agent, { turn: 1 }); assert.equal(w.card().state, 'passed');
});
test('running the checks on a paused task keeps it paused', async () => {
  const w = world({ config: { steps: 1 } }); await w.begin(); assert.equal(await w.next(2), 'pause');
  await w.engine.checkNow(w.agent);
  assert.equal(w.card().state, 'passed'); assert.match(w.card().paused, /1 step/);
  await w.engine.checkNow(w.agent); assert.match(w.card().paused, /1 step/);
});
test('/check after a restart uses the turn that is on screen', async () => {
  const w = world(); await w.engine.checkNow(w.agent, { newest: 7 }); assert.equal(w.card(7).state, 'passed');
  await w.begin(); await w.engine.checkNow(w.agent, { newest: 7 }); assert.equal(w.card(1).state, 'passed');
});
test('after three faults it says once that it is off, then stays silent, and returns the next day', async () => {
  const w = world(), inbox = w.agent.inbox;
  Object.defineProperty(w.agent, 'inbox', { configurable: true, get() { throw new Error('boom'); } });
  for (let i = 0; i < 3; i++) { await w.begin(); w.put('a.js', 'x'.repeat(i + 1)); await w.stop(); }
  assert.match(w.card(2).note, /had a problem/); assert.match(w.card(3).note, /switched itself off/);
  await w.begin(); await w.stop(); assert.equal(w.card(4), undefined);
  Object.defineProperty(w.agent, 'inbox', { configurable: true, value: inbox }); w.clock += 25 * 3600e3;
  await w.begin(); w.put('a.js', 'back'); await w.stop(); assert.equal(w.card(5).state, 'passed');
});
test('after a rewind an old result never appears under new work', async () => {
  const w = world(); const go = t => w.engine.step({ agent: w.agent, turn: t, step: 1, messages: [{ source: { kind: 'user' } }] });
  await w.begin(); w.put('a.js', '1'); await w.stop(); await w.begin(); w.put('a.js', '22'); await w.stop();
  assert.equal(w.card(2).state, 'passed');
  await go(2); assert.equal(w.card(2), undefined); assert.equal(w.card(1).state, 'passed');
});
const PYT = 'import unittest\nclass T(unittest.TestCase):\n    def test_a(self):\n        self.assertEqual(1, 1)\n';
test('a project in a subfolder is checked there', async () => {
  const w = world({ script: null }); await w.begin(); w.put('runway/runway.py', '1'); w.put('runway/test_runway.py', PYT); await w.stop();
  assert.equal(w.card().state, 'passed'); assert.match(w.asked[0].detail, /folder `runway`/); assert.match(w.specs[0].cwd, /runway$/);
});
test('a fix in another folder cannot hide a failure', async () => {
  const w = world({ script: null, outcomes: [1, 1] }); await w.begin(); w.put('one/a.py', '1'); w.put('one/test_a.py', PYT); await w.stop();
  assert.equal(w.card().state, 'fixing'); w.put('two/b.py', '1'); w.put('two/test_b.py', PYT); await w.stop();
  assert.ok(w.specs.slice(1).some(s => /one$/.test(s.cwd))); assert.notEqual(w.card().state, 'passed');
});
test('Run again checks the same folders, also after a restart', async () => {
  const w = world({ outcomes: [0, { code: 1, text: 'a' }, { code: 1, text: 'b' }] }); await w.begin(); w.put('sub/a.py', '1'); w.put('sub/test_a.py', PYT); await w.stop();
  const n = w.runs; w.engine.forget({ id: 's1' }); await w.engine.checkNow(w.agent, { turn: 1 });
  assert.ok(w.specs.slice(n).some(s => /sub$/.test(s.cwd)));
});
test('V4 Pro gets its own cost limit', async () => {
  const w = world(); await w.begin(); const u = { inputTokens: 57139, cacheReadTokens: 729344, outputTokens: 27001 };
  w.engine.used({ id: 's1' }, u, 'deepseek-v4-pro'); assert.notEqual(await w.next(2), 'pause');
  for (let i = 0; i < 5; i++) w.engine.used({ id: 's1' }, u, 'deepseek-v4-pro'); assert.equal(await w.next(3), 'pause');
});
test('one folder over the limit reads as one', async () => {
  const w = world({ script: null }); await w.begin(); for (let i = 0; i < 6; i++) w.put(`p${i}/test_a.py`, PYT); await w.stop();
  assert.match(w.card().left, /^1 more folder with checks was/);
});
test('folders that were left out make it Partly checked', async () => {
  const w = world({ script: null }); await w.begin(); for (let i = 0; i < 7; i++) w.put(`p${i}/test_a.py`, PYT); await w.stop();
  assert.equal(w.engine.accept('s1', 1)?.state, 'partly'); assert.equal(w.card().state, 'partly'); assert.match(w.card().left, /2 more folders/);
});

// Starter tests and points. Each answer goes with a word of its question.
const OK2 = { code: 0, text: 'tests 2\npass 2\nfail 0' }, EMPTY = { code: 1, text: 'tests 2\npass 0\nfail 2' }, BLIND = { code: 0, text: 'tests 2\npass 2\nfail 0' };
const fresh = (options = {}, yes = 'Yes, write tests') => { const w = world({ script: '', ...options }); w.reply = q => /no tests/.test(q.question) ? yes : 'Allow and run'; return w; };
const writeTests = w => { w.put('package.json', '{"scripts":{"test":"node --test"}}'); w.put('sum.test.js', "test('adds', () => { assert.equal(1, 1) });\ntest('odd', () => { assert.ok(1) });"); };
const code = (w, t = 'exports.add = (a, b) => a + b;') => w.put('sum.js', t);

test('starter tests: asks, writes, runs, tries them on empty code, and says Partly checked', async () => {
  const w = fresh({ outcomes: [OK2, OK2, EMPTY] }); await w.begin(); code(w); await w.stop();
  assert.equal(w.steers.length, 1); assert.match(w.steers[0].content[0].text, /3 to 8 small tests/); assert.equal(w.card().state, 'writing'); assert.equal(w.runs, 0);
  await w.next(2); writeTests(w); await w.stop();
  assert.equal(w.runs, 3); assert.equal(w.steers.length, 1); assert.equal(w.asked.length, 2);
  assert.equal(w.card().state, 'partly'); assert.equal(w.card().starter.noticed, 2); assert.equal(w.card().starter.total, 2);
  assert.notEqual(w.specs[1].cwd, w.root); assert.equal(w.logs.length, 0);
});
test('starter tests: they stay Partly checked in the next task, until the user accepts them', async () => {
  const w = fresh({ outcomes: [OK2, OK2, EMPTY, OK2] }); await w.begin(); code(w); await w.stop(); await w.next(2); writeTests(w); await w.stop();
  await w.begin(); code(w, 'exports.add = (a, b) => b + a;'); await w.stop();
  assert.equal(w.runs, 4); assert.equal(w.card().state, 'partly'); assert.ok(w.card().starter);
  assert.equal(w.engine.accept('s1', 2).state, 'passed');
  await w.begin(); code(w, 'exports.add = (a, b) => b + a + 0;'); await w.stop(); assert.equal(w.card().state, 'passed'); assert.equal(w.card().starter, undefined);
});
test('starter tests: weak ones go back once, and only once', async () => {
  const w = fresh({ outcomes: [OK2, OK2, BLIND] }); await w.begin(); code(w); await w.stop(); await w.next(2); writeTests(w); await w.stop();
  assert.equal(w.steers.length, 2); assert.match(w.steers[1].content[0].text, /Only 0 of 2 noticed/); assert.equal(w.card().state, 'writing');
  await w.next(3); w.put('sum.test.js', "test('adds', () => { assert.equal(1, 1) });"); await w.stop();
  assert.equal(w.steers.length, 2); assert.equal(w.card().state, 'partly'); assert.deepEqual(w.card().weak, []); assert.equal(w.card().starter.noticed, 0);
});
test('starter tests: when nothing is improved, the first result stands', async () => {
  const w = fresh({ outcomes: [OK2, OK2, BLIND] }); await w.begin(); code(w); await w.stop(); await w.next(2); writeTests(w); await w.stop(); await w.next(3); await w.stop();
  assert.equal(w.card().state, 'partly'); assert.equal(w.steers.length, 2);
  assert.equal(w.engine.accept('s1', 1).state, 'passed');
});
test('starter tests: a mistake they find is sent back like any other', async () => {
  const w = fresh({ outcomes: [{ code: 1, text: 'tests 2\npass 1\nfail 1' }, OK2, OK2, EMPTY] }); await w.begin(); code(w); await w.stop(); await w.next(2); writeTests(w); await w.stop();
  assert.match(w.steers[1].content[0].text, /they failed/); assert.equal(w.card().state, 'fixing');
  await w.next(3); code(w, 'exports.add = (a, b) => a + b; // fixed'); await w.stop(); assert.equal(w.card().state, 'partly'); assert.equal(w.card().fixes, 1);
});
test('starter tests: once written, loosening them is noticed', async () => {
  const w = fresh({ outcomes: [{ code: 1, text: 'tests 2\npass 1\nfail 1' }, OK2, OK2, EMPTY] }); await w.begin(); code(w); await w.stop(); await w.next(2); writeTests(w); await w.stop();
  await w.next(3); w.put('sum.test.js', "test('adds', () => { assert.equal(1, 1) });"); await w.stop(); assert.equal(w.card().weak[0].why, 'fewer tests');
});
test('starter tests: Not now holds for this chat, Never for this project', async () => {
  let w = fresh({}, 'Not now'); await w.begin(); code(w); await w.stop(); assert.equal(w.card().state, 'unverified'); assert.equal(w.steers.length, 0);
  await w.begin(); code(w, 'exports.a = 12;'); await w.stop(); assert.equal(w.asked.length, 1);
  w = fresh({}, 'Never in this project'); await w.begin(); code(w); await w.stop(); w.engine.forget(w.agent.session); await w.begin(); code(w, 'exports.a = 12;'); await w.stop(); assert.equal(w.asked.length, 1);
});
test('starter tests: no answer, switched off, a web page, or tests already there: nothing is written', async () => {
  let w = fresh(); w.reply = () => { throw new Error('closed'); }; await w.begin(); code(w); await w.stop(); assert.equal(w.steers.length, 0); assert.equal(w.card().state, 'unverified'); assert.equal(w.engine.guard.off(), false);
  w = fresh({ config: { starter: false } }); await w.begin(); code(w); await w.stop(); assert.equal(w.asked.length, 0);
  w = fresh(); await w.begin(); w.put('index.html', '<p>'); code(w); await w.stop(); assert.equal(w.asked.length, 0);
  w = fresh({ files: { 'old.test.js': 'test("a", () => {})' } }); await w.begin(); code(w); await w.stop(); assert.equal(w.asked.length, 0);
});
test('starter tests: DeepSeek writes none', async () => {
  let w = fresh(); await w.begin(); code(w); await w.stop(); await w.next(2); await w.stop(); assert.equal(w.card().state, 'unverified'); assert.match(w.card().note, /wrote no tests/); assert.equal(w.steers.length, 1);
  w = fresh(); await w.begin(); code(w); await w.stop(); await w.next(2); code(w, 'exports.b = 12345;'); await w.stop(); assert.equal(w.card().state, 'unverified'); assert.match(w.card().note, /no tests that TideCheck can run/); assert.equal(w.steers.length, 1);
});
test('starter tests: a new message from the user comes first', async () => {
  const w = fresh(); w.reply = () => { w.agent.inbox.nextStep.push({ source: { kind: 'user' } }); return 'Yes, write tests'; }; await w.begin(); code(w); await w.stop();
  assert.equal(w.steers.length, 0); assert.equal(w.card().state, 'unverified');
});

const P = [{ text: 'Adds numbers', test: 'adds' }, { text: 'Looks nice' }];
test('points: shown on the card, decided by the test and not by DeepSeek', async () => {
  const w = world({ files: { 'sum.test.js': "test('adds', () => { assert.equal(1, 1) })" } }); await w.begin(); await w.engine.points(w.agent, P); w.put('a.js', '1'); await w.stop();
  assert.match(w.steers[0].content[0].text, /2\. Looks nice/); await w.stop(); // reminded once about the open point
  assert.deepEqual(w.card().points.map(p => p.state), ['tested', 'open']); assert.equal(w.card().state, 'passed'); assert.equal(w.steers.length, 1);
});
test('points: a failed check proves nothing', async () => {
  const w = world({ outcomes: [1], config: { fixes: 0 }, files: { 'sum.test.js': "test('adds', () => { assert.equal(1, 1) })" } }); await w.begin(); await w.engine.points(w.agent, P); w.put('a.js', '1'); await w.stop();
  assert.deepEqual(w.card().points.map(p => p.state), ['open', 'open']);
});
test('points: a new task starts without old ones, Continue keeps them', async () => {
  const w = world(); await w.begin(); await w.engine.points(w.agent, P); w.engine.resume(w.agent.session); await w.begin(); assert.equal(w.engine.pointsOf('s1').points.length, 2);
  await w.begin(); assert.equal(w.engine.pointsOf('s1'), undefined);
});
test('points: the user can change or skip them, and DeepSeek hears it', async () => {
  const w = world(); await w.begin(); assert.equal(w.engine.edit('s1', ['x']), undefined); await w.engine.points(w.agent, P);
  assert.match(w.engine.edit('s1', ['Adds numbers', 'Mine']), /1\. Adds numbers\n2\. Mine/); assert.deepEqual(w.engine.pointsOf('s1').points, [P[0], { text: 'Mine' }]);
  await w.engine.points(w.agent, [{ text: 'Easier' }]); assert.equal(w.engine.pointsOf('s1').points.length, 2);
  assert.match(w.engine.edit('s1', []), /does not want/); assert.equal((await w.engine.points(w.agent, P)).skipped, true);
});
test('points: not for helpers, and off when switched off', async () => {
  let w = world(); w.agent.session.header.origin = 'subagent'; await w.begin(); assert.equal(await w.engine.points(w.agent, P), undefined);
  w = world({ config: { points: false } }); await w.begin(); assert.equal(await w.engine.points(w.agent, P), undefined); assert.equal(await w.engine.points(undefined, P), undefined);
});
test('points: running the checks again on an old card keeps that card\'s points', async () => {
  const w = world({ files: { 'sum.test.js': "test('adds', () => { assert.equal(1, 1) })" } }); await w.begin(); await w.engine.points(w.agent, P); w.put('a.js', '1'); await w.stop();
  await w.begin(); await w.engine.points(w.agent, [{ text: 'Other' }]); await w.engine.checkNow(w.agent, { turn: 1 }); assert.deepEqual(w.card(1).points.map(p => p.text), ['Adds numbers', 'Looks nice']);
});

// Several projects in one folder, like the app's default workspace.
const OTHER = { 'runway/test_runway.py': 'class T(TestCase):\n    def test_a(self): self.assertTrue(1)\n', 'runway/runway.py': 'x = 1\n' };
const app = (w, f, t) => w.put(`shop/${f}`, t), appTests = w => { app(w, 'package.json', '{"scripts":{"test":"node --test"}}'); app(w, 'sum.test.js', "test('adds', () => { assert.equal(1, 1) });\ntest('odd', () => { assert.ok(1) });"); };
test('starter tests: another project in the same folder has tests, this one does not', async () => {
  const w = fresh({ files: OTHER, outcomes: [OK2, OK2, EMPTY, OK2] }); await w.begin(); app(w, 'sum.js', 'exports.add = (a, b) => a + b;'); await w.stop();
  assert.match(w.asked[0].question, /no tests/); assert.match(w.asked[0].detail, /shop/); await w.next(2); appTests(w); await w.stop();
  assert.equal(w.card().state, 'partly'); assert.deepEqual(w.card().starter.files, ['shop/sum.test.js']); assert.equal(w.card().starter.noticed, 2); assert.equal(w.logs.length, 0);
  await w.begin(); app(w, 'sum.js', 'exports.add = (a, b) => b + a;'); await w.stop(); assert.equal(w.card().state, 'partly');
  assert.equal(w.engine.accept('s1', 2).state, 'passed');
});
test('starter tests: Never counts for one project only', async () => {
  const w = fresh({ files: OTHER }, 'Never in this project'); await w.begin(); app(w, 'sum.js', '1'); await w.stop(); w.engine.forget(w.agent.session);
  await w.begin(); app(w, 'sum.js', '12'); await w.stop(); assert.equal(w.asked.length, 1);
  await w.begin(); w.put('blog/post.js', '1'); await w.stop(); assert.equal(w.asked.length, 2);
});
test('starter tests: code in src with tests beside it is one project', async () => {
  const w = fresh({ files: { 'tests/a.test.js': 'test("a", () => {})' } }); await w.begin(); w.put('src/a.js', '1'); await w.stop(); assert.equal(w.asked.filter(q => /no tests/.test(q.question)).length, 0);
});
test('code without points: one reminder for the task, and none for other files, tools or after points', async () => {
  const w = world(), s = { id: 's1', header: { cwd: w.root } }; await w.begin();
  const wrote = (file, tool = 'write') => w.engine.wrote(s, tool, { file_path: join(w.root, file) });
  wrote('notes.md'); wrote('a.js', 'edit'); w.engine.wrote(s, 'write', 'no json'); w.engine.wrote(s, 'write', undefined); w.engine.wrote({ id: 'other' }, 'write', { file_path: 'a.js' }); assert.equal(w.steers.length, 0);
  wrote('a.js'); wrote('b.js'); assert.equal(w.steers.length, 1); assert.match(w.steers[0].content[0].text, /tidecheck_points/); assert.notEqual(w.steers[0].source.kind, 'user');
  await w.begin(); wrote('c.js'); assert.equal(w.steers.length, 2);
  await w.begin(); w.engine.points({ session: s }, ['Adds']); wrote('d.js'); assert.equal(w.steers.length, 2);
  await w.begin(); w.engine.points({ session: s }, ['Adds']); w.engine.edit('s1', []); wrote('e.js'); assert.equal(w.steers.length, 2, 'the user skipped them');
});
test('no reminder when points are switched off, or for helpers', async () => {
  const w = world({ config: { points: false } }); await w.begin(); w.engine.wrote({ id: 's1', header: { cwd: w.root } }, 'write', { file_path: join(w.root, 'a.js') }); assert.equal(w.steers.length, 0);
  const v = world(); await v.begin(); v.engine.wrote({ id: 's1', header: { cwd: v.root, origin: 'subagent' } }, 'write', { file_path: 'a.js' }); assert.equal(v.steers.length, 0);
});
test('the card and the page know how much of the limits a task used', async () => {
  const w = world({ config: { steps: 4 } }); assert.equal(w.engine.usageOf('s1'), undefined); await w.begin(); w.put('a.js', '1'); await w.stop();
  const u = w.card().used; assert.equal(u.steps, 1); assert.equal(u.share, 0.25); assert.equal(u.dollars, 0); assert.ok(u.ms >= 0); assert.equal(w.engine.usageOf('s1').steps, 1);
});

test('"Always allow and run": no more questions in this folder, until the user takes it back', async () => {
  const w = world({ answer: 'Always allow and run' }); await w.begin(); w.put('a.js', '1'); await w.stop();
  assert.deepEqual(w.asked[0].options, ['Allow and run', 'Always allow and run', 'Not now']); assert.match(w.asked[0].detail, /changed commands/); assert.equal(w.card().state, 'passed');
  await w.begin(); w.put('package.json', JSON.stringify({ scripts: { test: 'node other.js' } })); w.put('blog/package.json', '{"scripts":{"test":"node --test"}}'); w.put('blog/b.js', '1'); await w.stop();
  assert.equal(w.asked.length, 1); assert.equal(w.runs, 3);
  const [one] = w.engine.always(); assert.equal(one.folder, w.root); w.engine.askAgain(one.folder); assert.deepEqual(w.engine.always(), []);
  await w.begin(); w.put('a.js', '22'); await w.stop(); assert.equal(w.asked.length, 2);
});
test('"Always allow and run" in one folder says nothing about another', async () => {
  const w = world({ answer: 'Always allow and run' }), other = world().root; await w.begin(); w.put('a.js', '1'); await w.stop();
  w.agent.session.header.cwd = other; await w.begin(); writeFileSync(join(other, 'a.js'), '1'); await w.stop(); assert.equal(w.asked.length, 2);
});

test('a mistake that was found and fixed is written down once, an old or unfixed one is not', async () => {
  const w = world({ outcomes: [{ code: 1, text: 'AssertionError: 5.9 != 6' }, 0, 0], files: { 'sum.js': 'a' } }), list = () => { try { return JSON.parse(readFileSync(join(w.dir, 'fixed.json'), 'utf8')).list; } catch { return []; } };
  // Each text has another length, because two files written in the same moment can have the same time.
  await w.begin(); w.put('sum.js', 'bb'); await w.stop(); assert.equal(list().length, 0, 'not fixed yet'); w.clock += 5000; w.put('sum.js', 'ccc'); await w.stop(); assert.equal(w.card().state, 'passed');
  const [f] = list(); assert.equal(list().length, 1); assert.deepEqual([f.chat, f.files, f.rounds, f.root, f.at - f.found], ['s1', ['sum.js'], 1, w.root, 5000]); assert.match(f.output, /5\.9 != 6/);
  await w.begin(); w.put('sum.js', 'dddd'); await w.stop(); assert.equal(list().length, 1);
  const x = world({ outcomes: [1], files: { 'sum.js': 'a' } }); await x.begin(); for (const t of 'bcde') { x.put('sum.js', t.repeat(t.charCodeAt(0) - 96)); await x.stop(); } assert.equal(existsSync(join(x.dir, 'fixed.json')), false);
});

test('time between two answers does not count, so the result of a long team is not refused', async () => {
  const w = world({ config: { minutes: 30 } }); await w.begin(); w.clock += 5 * 60e3; w.engine.ended(w.agent.session);
  w.clock += 95 * 60e3; assert.equal(w.engine.usageOf('s1').ms, 5 * 60e3);
  assert.equal(await w.begin('plugin:dsh-tidecrew'), undefined); assert.equal(w.card(), undefined); assert.equal(w.engine.usageOf('s1').ms, 5 * 60e3);
});
test('the work itself still counts over several answers, so nothing runs away', async () => {
  const w = world({ config: { minutes: 30 } }); await w.begin();
  for (let i = 0; i < 2; i++) { w.clock += 14 * 60e3; w.engine.ended(w.agent.session); w.clock += 60 * 60e3; assert.equal(await w.begin('plugin:other'), undefined); }
  w.clock += 3 * 60e3; assert.equal(await w.next(2), 'pause'); assert.match(w.card().note, /30 minutes/);
});
test('an answer that ends while a question is open counts neither time twice', async () => {
  const w = world({ config: { minutes: 30 } }); await w.begin(); const back = w.engine.waiting(w.agent); w.clock += 10 * 60e3; w.engine.ended(w.agent.session); w.clock += 10 * 60e3; back(); w.clock += 10 * 60e3;
  assert.equal(await w.begin('plugin:other'), undefined); assert.equal(w.engine.usageOf('s1').ms, 0);
});

test('the sleep of the PC does not count as work, but real work does', async () => {
  const w = world({ config: { minutes: 30 } }); await w.begin(); w.engine.beat(); w.clock += 3 * 3600e3; assert.equal(await w.next(2), undefined); assert.equal(w.engine.usageOf('s1').ms, 0);
  for (let i = 0; i < 31 * 4; i++) { w.clock += 15e3; w.engine.beat(); } assert.equal(await w.next(3), 'pause');
});
test('a sleep between two answers or during a question is not taken off twice', async () => {
  const w = world({ config: { minutes: 30 } }); await w.begin(); w.engine.beat(); w.engine.ended(w.agent.session); w.clock += 3600e3; w.engine.beat(); await w.begin('plugin:other'); w.clock += 60e3; w.engine.beat(); assert.equal(w.engine.usageOf('s1').ms, 60e3);
  const back = w.engine.waiting(w.agent); w.clock += 3600e3; w.engine.beat(); back(); assert.equal(w.engine.usageOf('s1').ms, 60e3);
});

test('hours at the edge of an answer or a question are taken off once', async () => {
  const w = world({ config: { minutes: 30 } }); w.engine.beat(); w.clock += 3600e3; await w.begin(); w.clock += 5e3; w.engine.beat(); assert.equal(w.engine.usageOf('s1').ms, 5e3);
  const back = w.engine.waiting(w.agent); w.clock += 3600e3; back(); w.clock += 5e3; w.engine.beat(); assert.equal(w.engine.usageOf('s1').ms, 10e3);
  w.clock += 3600e3; w.engine.ended(w.agent.session); w.clock += 3600e3; w.engine.beat(); await w.begin('plugin:other'); assert.equal(w.engine.usageOf('s1').ms, 10e3);
});
