// Whole tasks with a web page. The browser is a stand-in here; page.test.js uses the real one.
import { tempDir } from './temp.js';
import test from 'node:test'; import assert from 'node:assert/strict'; import { mkdirSync, writeFileSync } from 'node:fs'; import { dirname, join } from 'node:path';
import { makeEngine } from '../src/engine.js'; import { foreign, goalTool } from '../src/goals.js'; import { readPlan, sourceOf } from '../src/writer.js';

const PAGE = '<!doctype html><html><body><canvas id=c></canvas><script>1</script></body></html>', ASK = 'Make an offline page with a black hole. Hold to make a well.';
const HOLD = { name: 'hold makes a well', steps: [{ do: 'hold', on: '#c' }, { do: 'check', on: '#c', read: 'data-well', is: 'equals', value: 'on' }] };
// `plays` says for each opening of the page which tests fail and which prove nothing.
function world({ plays = [{}], allow = 'Allow and run', browser = () => 'edge', config = {}, words = ASK, answers = [], dir = tempDir() } = {}) {
  const root = tempDir(), w = { root, dir, thoughts: [], asked: [], steers: [], logs: [], opened: [] }, session = { id: 's1', header: { cwd: root } }; let turn = 0;
  w.put = files => { for (const [f, t] of Object.entries(files)) { mkdirSync(dirname(join(root, f)), { recursive: true }); writeFileSync(join(root, f), t); } };
  w.agent = { session, inbox: { nextStep: [] }, steer: m => w.steers.push(m.content[0].text) };
  w.engine = makeEngine({ dir, config, think: async b => { w.thoughts.push(b); const a = answers[w.thoughts.length - 1]; if (a instanceof Error) throw a; return { text: a ?? '', usage: { inputTokens: 5000, cacheReadTokens: 0, outputTokens: 800 }, model: 'deepseek-v4-pro' }; }, browser, log: t => w.logs.push(t), ask: async q => { w.asked.push(q); return allow; },
    subprocess: { spawn: () => ({ done: Promise.resolve({ exitCode: 0 }), collected: { stdout: { readFrom: () => ({ text: '3 passed' }) } } }) },
    tryPage: async o => { w.opened.push(o); const p = plays[Math.min(w.opened.length, plays.length) - 1], results = [], about = [], one = (id, bad, summary) => results.push({ id, label: id, command: 'opened', status: bad ? 'failed' : 'passed', output: bad ?? '', summary, signature: bad ?? '', ms: 1 });
      for (const { file } of o.pages) { one(`page:${file}`, p.broken, ''); const l = o.tests[file] ?? []; if (p.broken || !l.length) continue; one(`test:page:${file}`, l.some(t => p.fails?.includes(t.name)) ? p.fails.join() : undefined, `${l.length} passed`); for (const t of l) about.push({ file, name: t.name, text: t.name, ok: !p.fails?.includes(t.name), ...(p.fails?.includes(t.name) ? { why: 'it shows off' } : {}), ...(p.easy?.includes(t.name) ? { easy: true } : {}) }); }
      return { results, about }; } });
  const tool = goalTool({ set: (agent, points) => w.engine.points(agent, points) });
  w.tool = args => tool.execute(args, { agent: w.agent });
  w.begin = (text = words) => w.engine.step({ agent: w.agent, turn: ++turn, step: 1, messages: [{ id: `m${turn}`, source: { kind: 'user' }, content: [{ type: 'text', text }] }] });
  w.stop = () => w.engine.stopping({ agent: w.agent, turn, signal: new AbortController().signal }); w.card = () => w.engine.cards('s1')[turn]; w.turn = () => turn; return w;
}
const P = 'Holding still makes a gravity well', SHOWS = PAGE.replace('<script>', '<script>c.dataset.well="off";'), plan = (more = {}) => JSON.stringify({ tests: [HOLD], covers: { 1: [HOLD.name] }, ...more });

test('page task: a small request of its own writes the tests, and DeepSeek is not disturbed', async () => {
  const w = world({ answers: [plan()] }); await w.begin(); await w.tool({ points: [{ text: P }] }); w.put({ 'index.html': SHOWS }); await w.stop();
  assert.match(w.asked[0].question, /open and try your web page/); assert.match(w.asked[0].detail, /the result card shows how much/); assert.equal(w.opened[0].offline, true);
  assert.equal(w.thoughts.length, 1); assert.equal(w.thoughts[0].effort, 'low'); assert.match(w.thoughts[0].system, /Write 2 to 4 tests/); assert.match(w.thoughts[0].text, /Hold to make a well[\s\S]*1\. Holding still[\s\S]*dataset\.well/);
  const c = w.card(); assert.equal(c.state, 'partly'); assert.equal(c.points[0].state, 'tested'); assert.equal(c.page.own, true); assert.equal(w.steers.length, 0); assert.ok(c.page.dollars > .002 && c.page.dollars < .02, String(c.page.dollars));
  assert.equal(w.engine.accept('s1', 1).state, 'passed'); assert.deepEqual(w.logs, []);
  await w.begin('Make the ring blue'); w.put({ 'index.html': SHOWS + '  ' }); await w.stop(); // accepted tests stay and cost nothing
  assert.equal(w.card().state, 'passed'); assert.equal(w.thoughts.length, 1); assert.equal(w.card().page.dollars, undefined);
  const n = world({ dir: w.dir, answers: [plan()] }); await n.begin(); n.put({ 'index.html': SHOWS }); await n.stop(); assert.match(n.asked[0].detail, /In your last web page task this cost about 0\.\d cents\./);
});
test('page task: DeepSeek only adds the attributes that a test needs, and their price counts too', async () => {
  const needs = [{ on: '#c', attribute: 'data-well', means: 'on while the well is active' }], w = world({ answers: [plan({ needs })] }); await w.begin(); await w.tool({ points: [{ text: P }] }); w.put({ 'index.html': PAGE }); await w.stop();
  assert.equal(w.card().state, 'writing'); assert.equal(w.card().doing, 'Preparing the page for its tests'); assert.match(w.steers[0], /- data-well on #c: on while the well is active/); assert.match(w.steers[0], /do not write a test program/); assert.ok(w.steers[0].length < 900); assert.equal(w.opened.length, 1);
  const own = w.engine; own.used(w.agent.session, { inputTokens: 1000, cacheReadTokens: 100000, outputTokens: 500 }, 'deepseek-v4-pro'); w.put({ 'index.html': SHOWS }); await w.stop();
  assert.equal(w.card().state, 'partly'); assert.equal(w.card().points[0].state, 'tested'); assert.ok(w.card().page.dollars > .006); assert.equal(w.steers.length, 1); assert.equal(w.thoughts.length, 1);
  const lazy = world({ answers: [plan({ needs })] }); await lazy.begin(); lazy.put({ 'index.html': PAGE }); await lazy.stop(); await lazy.stop(); assert.equal(lazy.card().state, 'partly'); assert.match(lazy.card().note, /nobody tried/);
});
test('page task: a real mistake goes to DeepSeek, and a second look cannot hide it', async () => {
  const cheat = JSON.stringify({ tests: [{ name: HOLD.name, steps: [{ do: 'hold', on: '#c' }, { do: 'move', on: '#c' }, HOLD.steps[1]] }] });
  const w = world({ answers: [plan(), cheat], plays: [{}, { fails: [HOLD.name] }, {}] }); await w.begin(); await w.tool({ points: [{ text: P }] }); w.put({ 'index.html': SHOWS }); await w.stop();
  assert.equal(w.thoughts.length, 2); assert.match(w.thoughts[1].text, /These failed:[\s\S]*it shows off/); assert.equal(w.card().state, 'fixing'); assert.match(w.steers[0], /used the web page in a real browser[\s\S]*do not write a test program/); assert.equal(w.opened.length, 2);
  w.put({ 'index.html': SHOWS + ' ' }); await w.stop(); assert.equal(w.card().state, 'partly'); assert.equal(w.card().points[0].state, 'tested'); assert.deepEqual(w.opened.at(-1).tests['index.html'][0].steps, HOLD.steps);
});
test('page task: a slip in a test is corrected without DeepSeek, and a test that proves nothing is written again', async () => {
  const wrong = { name: 'opens', steps: [{ do: 'click', on: '#wrong' }, { do: 'check', on: '#x', is: 'changed' }] }, right = { ...wrong, steps: [{ do: 'click', on: '#c' }, wrong.steps[1]] }, better = { name: HOLD.name, steps: [HOLD.steps[0], { do: 'check', on: '#c', read: 'data-well', is: 'changed' }] };
  const w = world({ answers: [plan({ tests: [HOLD, wrong] }), JSON.stringify({ tests: [right, better] })], plays: [{}, { fails: ['opens'], easy: [HOLD.name] }, {}] }); await w.begin(); await w.tool({ points: [{ text: P }] }); w.put({ 'index.html': SHOWS }); await w.stop();
  assert.equal(w.steers.length, 0); assert.equal(w.opened.length, 3); assert.deepEqual(w.opened[2].tests['index.html'].map(t => t.steps), [better.steps, right.steps]); assert.equal(w.card().state, 'partly'); assert.deepEqual(w.card().weak, []);
});
test('page task: a changed test of yours is shown, and an old failed one is written afresh', async () => {
  const other = JSON.stringify({ tests: [{ ...HOLD, steps: [{ do: 'hold', on: '#new' }, HOLD.steps[1]] }] });
  const w = world({ answers: [plan(), other], plays: [{}, {}, { fails: [HOLD.name] }, {}] }); await w.begin(); await w.tool({ points: [{ text: P }] }); w.put({ 'index.html': SHOWS }); await w.stop(); w.engine.accept('s1', 1);
  await w.begin('Rename the canvas'); w.put({ 'index.html': SHOWS + ' ' }); await w.stop(); assert.equal(w.card().state, 'partly'); assert.deepEqual(w.card().weak, [{ file: 'page test "hold makes a well"', why: 'changed' }]);
  const f = world({ config: { fixes: 0 }, answers: [plan(), '{"tests":[]}', plan()], plays: [{}, { fails: [HOLD.name] }, {}, {}] }); await f.begin(); f.put({ 'index.html': SHOWS }); await f.stop(); assert.equal(f.card().state, 'failed');
  await f.begin('Try again please'); f.put({ 'index.html': SHOWS + ' ' }); await f.stop(); assert.deepEqual(f.opened[2].tests, {}); assert.equal(f.card().state, 'partly'); assert.equal(f.thoughts.length, 3);
});
test('page task: a page that nobody tried is never "Passed"', async () => {
  for (const answers of [[], ['no idea'], ['{"tests":[]}'], [new Error('offline')]]) { const w = world({ answers }); await w.begin(); w.put({ 'index.html': PAGE }); await w.stop(); assert.equal(w.card().state, 'partly'); assert.match(w.card().note, /nobody tried/); assert.equal(w.steers.length, 0); assert.equal(w.engine.accept('s1', 1).state, 'partly'); }
  const still = world(); await still.begin(); still.put({ 'index.html': '<!doctype html><html><body><p>Hello</p></body></html>' }); await still.stop(); assert.equal(still.card().state, 'passed'); assert.equal(still.thoughts.length, 0);
});
test('page task: not allowed, no Edge, or switched off', async () => {
  const no = world({ allow: 'Not now' }); await no.begin(); no.put({ 'index.html': PAGE }); await no.stop(); assert.equal(no.card().state, 'unverified'); assert.equal(no.opened.length + no.thoughts.length, 0);
  const none = world({ browser: () => undefined }); await none.begin(); none.put({ 'index.html': PAGE }); await none.stop(); assert.match(none.card().note, /only with Microsoft Edge/); assert.equal(none.asked.length, 0);
  const off = world({ config: { pages: false } }); await off.begin(); off.put({ 'index.html': PAGE }); await off.stop(); assert.match(off.card().note, /found no checks/); assert.equal(off.opened.length, 0);
});
test('writer: reads the page without styles and pictures, and takes only what fits', async () => {
  const root = tempDir(), at = join(root, 'site'); mkdirSync(at); writeFileSync(join(at, 'a.js'), 'const hidden = 1;'); writeFileSync(join(root, 'secret.js'), 'no');
  writeFileSync(join(at, 'index.html'), `<style>p{color:red}</style><img src="data:image/png;base64,${'A'.repeat(200)}"><script src="a.js?v=1"></script><script src="../../secret.js"></script><script src="https://x.y/z.js"></script>`);
  const text = await sourceOf(root, 'site/index.html'); assert.match(text, /const hidden = 1/); assert.doesNotMatch(text, /color:red|AAAA|--- .*(secret|z\.js)/); writeFileSync(join(at, 'big.html'), 'x'.repeat(200e3)); assert.ok((await sourceOf(root, 'site/big.html')).length < 71e3);
  assert.equal(readPlan('nonsense'), undefined); const t = n => ({ name: n, steps: HOLD.steps });
  const p = readPlan(JSON.stringify({ tests: ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'old'].map(t), covers: { 1: ['a', 'zzz', 'old'], 2: 'x' } }), { points: ['one', 'two'], had: ['old'] }); assert.equal(p.tests.length, 6); assert.deepEqual(p.covers, [['a', 'old'], []]); assert.equal(p.needs[0].attribute, 'data-well');
  assert.deepEqual(readPlan(plan(), { source: '<i data-well="on">' }).needs, []);
});
test('open points: DeepSeek is reminded once, and naming a test is enough', async () => {
  const w = world({ config: { mistakes: false }, words: 'Write a function that adds two numbers' }); w.put({ 'package.json': '{"scripts":{"test":"node --test"}}', 'a.test.js': "test('adds', () => {})" });
  await w.begin(); await w.tool({ points: [{ text: '2 and 3 give 5' }, { text: 'It looks nice' }] }); w.put({ 'a.js': '1' }); await w.stop();
  assert.equal(w.steers.length, 1); assert.match(w.steers[0], /No test shows these points yet:\n1\. 2 and 3 give 5\n2\. It looks nice/); assert.equal(w.card().state, 'writing');
  await w.tool({ points: [{ text: '2 and 3 give 5', tests: ['adds'] }] }); await w.stop(); assert.equal(w.card().state, 'passed'); assert.deepEqual(w.card().points.map(p => p.state), ['tested', 'open']); assert.equal(w.steers.length, 1);
});
test('points come in the language of the user, and are sent back only once', async () => {
  const zh = [{ text: 'index.html 是单个自包含文件,零外部依赖' }];
  assert.equal(foreign([ASK], zh), 'Chinese or Japanese'); assert.equal(foreign(['做一个黑洞网页,可以离线运行'], zh), undefined); assert.equal(foreign(['做一个黑洞网页,可以离线运行'], [{ text: 'It works offline' }]), 'another language'); assert.equal(foreign(['Translate 你好 to English'], zh), undefined); assert.equal(foreign(['mujhe ek web page bana do'], [{ text: 'Page khulta hai' }]), undefined); assert.equal(foreign([], zh), undefined);
  const w = world(); await w.begin(); assert.match(await w.tool({ points: zh }), /in Chinese or Japanese, but the user does not/); assert.equal(w.engine.pointsOf('s1'), undefined); assert.match(await w.tool({ points: zh }), /The user sees these points/);
});
