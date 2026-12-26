import { tempDir } from './temp.js';
import test from 'node:test'; import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path';
import { makeHealth, owner, settingsOf, hide } from '../src/health.js';
import { describe, makeWork } from '../src/work.js';
import { judge } from '../src/judge.js';

const dir = () => tempDir();
const state = (more = {}) => ({ app: '0.3.0', plugins: { a: '1.0.0', b: '2.0.0' }, settings: { x: '1' }, failed: [], startMs: 20000, tools: 50, ...more });

test('health: the same fault is one line with a count', () => {
  const h = makeHealth({ dir: dir() });
  for (let i = 0; i < 1000; i++) h.fault({ plugin: 'a', text: `Request ${i} failed` });
  h.fault({ plugin: 'a', text: 'Other' });
  const { faults } = h.view();
  assert.equal(faults.length, 2); assert.equal(faults.find(f => f.count === 1000).plugin, 'a');
});
test('health: faults survive a restart and go after a week', () => {
  const d = dir(); let t = 1e12; const now = () => t;
  const h = makeHealth({ dir: d, now }); h.fault({ plugin: 'a', text: 'Broken' }); h.flush();
  assert.equal(makeHealth({ dir: d, now }).view().faults.length, 1);
  t += 8 * 86400e3; assert.equal(makeHealth({ dir: d, now }).view().faults.length, 0);
});
test('health: says what changed since the last start', () => {
  const d = dir(); makeHealth({ dir: d }).started(state());
  const h = makeHealth({ dir: d }); h.started(state({ app: '0.3.1', plugins: { a: '1.1.0', c: '1.0.0' }, settings: { x: '2' } }));
  assert.deepEqual(h.view().changes.map(c => c.text), ['DeepSeek Harness changed from 0.3.0 to 0.3.1', 'a changed from 1.0.0 to 1.1.0', 'c 1.0.0 was added', 'b was removed', 'The setting x was changed']);
});
test('health: a failed start keeps the last good start and what changed since', () => {
  const d = dir(); let t = 1000; const now = () => t;
  makeHealth({ dir: d, now }).started(state()); t = 2000;
  makeHealth({ dir: d, now }).started(state({ plugins: { a: '1.1.0', b: '2.0.0' }, failed: [{ plugin: 'a', text: 'no' }] })); t = 3000;
  const h = makeHealth({ dir: d, now }); h.started(state({ plugins: { a: '1.1.0', b: '2.0.0' }, failed: [{ plugin: 'a', text: 'no' }] }));
  assert.equal(h.view().good, 1000); assert.deepEqual(h.view().sinceGood, ['a changed from 1.0.0 to 1.1.0']);
});
test('health: the first start and a damaged file are not a change', () => {
  const d = dir(); writeFileSync(join(d, 'health.json'), '{oops'); const h = makeHealth({ dir: d }); h.started(state());
  assert.deepEqual(h.view().changes, []); assert.deepEqual(h.view().sinceGood, []);
});
test('health: secrets are hidden', () => {
  assert.doesNotMatch(hide('Bad key sk-abcdefghijklmnop1234 and token=abc123secret'), /abcdefghijklmnop|abc123secret/);
  const s = settingsOf('- id: one\n  config:\n    apiKey: hello\n- id: "two"\n  disabled: true\n');
  assert.deepEqual(Object.keys(s), ['one', 'two']); assert.doesNotMatch(JSON.stringify(s), /hello/);
});
test('health: names the plugin behind a message', () => {
  const plugins = ['dsh-x', '@me/dsh-y'];
  assert.equal(owner({ entry: '@me/dsh-y/sub', plugins }), '@me/dsh-y');
  assert.equal(owner({ entry: '@deepseek-ai/dsh-agent', stack: 'at C:\\a\\node_modules\\dsh-x\\lib\\i.js:1', plugins }), 'dsh-x');
  assert.equal(owner({ entry: 'dsh-xyz', plugins }), undefined);
  assert.equal(owner({ entry: '@deepseek-ai/dsh-agent', plugins }), undefined);
});

test('work: a normal end leaves nothing behind', () => {
  const d = dir(), w = makeWork({ dir: d, run: '1' }); w.open('s', 3); w.step('s', 'write a.js'); w.close('s');
  assert.equal(makeWork({ dir: d, run: '2' }).cut('s'), undefined);
});
test('work: a restart finds the open task, this run does not', () => {
  const d = dir(), w = makeWork({ dir: d, run: '1', now: () => 5 }); w.open('s', 3); w.step('s', 'write a.js');
  assert.equal(w.cut('s'), undefined);
  const next = makeWork({ dir: d, run: '2' });
  assert.deepEqual(next.cut('s'), { turn: 3, last: 'write a.js', at: 5 }); assert.equal(next.cut('other'), undefined);
  next.open('s', 4); assert.equal(next.cut('s'), undefined);
});

const report = (more = {}) => ({ started: true, startMs: 20000, tools: 50, failed: [], errors: [], chats: [{ name: 'Talk', ms: 600 }, { name: 'Write a file', ms: 700 }], screen: { tested: true, errors: [] }, ...more });
test('judge: safe', () => { const r = judge(report(), report({ tools: 53 }), { target: 'a' }); assert.equal(r.state, 'safe'); assert.match(r.points.join(), /3 more tools/); });
test('judge: a plugin that fails is named', () => {
  const r = judge(report(), report({ failed: [{ plugin: 'b', text: 'Boom' }] }), { target: 'a' });
  assert.equal(r.state, 'broken'); assert.equal(r.cause, 'b'); assert.match(r.points[0], /b does not start.*Boom/);
});
test('judge: an older problem is not blamed on the change', () => {
  const old = { failed: [{ plugin: 'b', text: 'Boom' }] }, r = judge(report(old), report(old), { target: 'a' });
  assert.equal(r.state, 'safe'); assert.match(r.points.join(), /b already had this problem/);
});
test('judge: the app does not start, hangs, a chat fails, the screen fails', () => {
  const no = judge(report(), report({ started: false, output: 'Error: x' }), { target: 'a' }); assert.equal(no.state, 'broken'); assert.equal(no.cause, 'a');
  assert.match(judge(report(), report({ started: false, late: true }), { target: 'a' }).points[0], /did not finish starting/);
  assert.match(judge(report(), report({ chats: [{ name: 'Talk', ms: 1, error: 'bad' }, { name: 'Write a file', ms: 1 }] }), { target: 'a' }).points[0], /"Talk" failed.*bad/);
  const s = judge(report(), report({ screen: { tested: true, errors: [{ plugin: 'a', text: 'x is not a function' }] } }), { target: 'a' });
  assert.equal(s.state, 'broken'); assert.match(s.points[0], /screen/);
});
test('judge: slower, and small differences are not slower', () => {
  assert.equal(judge(report(), report({ startMs: 32000 }), { target: 'a' }).state, 'slower');
  assert.equal(judge(report(), report({ startMs: 24000 }), { target: 'a' }).state, 'safe');
  assert.equal(judge(report({ startMs: 5000 }), report({ startMs: 9000 }), { target: 'a' }).state, 'safe');
});
test('judge: what was not tested is said, and today not starting means no result', () => {
  assert.match(judge(report(), report({ screen: { tested: false } }), { target: 'a' }).points.join(), /screen was not tested/);
  assert.equal(judge(report({ started: false }), report(), { target: 'a' }).state, 'untested');
});
test('work: steps in plain words, without secrets', () => {
  assert.equal(describe('write', { file_path: 'C:\\a b\\src\\app.js', content: 'x' }), 'Wrote app.js');
  assert.equal(describe('edit', '{"path":"src/app.js"}'), 'Changed app.js');
  assert.equal(describe('pwsh', { command: 'npm test\nmore' }), 'Ran "npm test"');
  assert.doesNotMatch(describe('pwsh', { command: 'curl -H "Authorization: Bearer abcdefghijkl12345" x' }), /abcdefghijkl/);
  assert.equal(describe('web_search', 'not json'), 'Used web_search'); assert.equal(describe('run_code', { code: 'x', description: 'Count files' }), 'Ran "Count files"');
});
test('work: the end of a turn never clears a task that an earlier run left open', () => {
  const d = dir(); makeWork({ dir: d, run: '1', now: () => 5 }).open('s', 3); const next = makeWork({ dir: d, run: '2' });
  next.close('s'); assert.equal(next.cut('s').turn, 3); next.open('s', 4); next.close('s'); assert.equal(next.cut('s'), undefined);
  assert.equal(makeWork({ dir: d, run: '3' }).cut('s'), undefined);
});
test('health: old faults of a plugin go when its version changes', () => {
  const h = makeHealth({ dir: dir(), now: () => 1e12 }), s = v => ({ app: '1', plugins: { a: v, b: '1' }, settings: {}, failed: [], startMs: 1, tools: 1 });
  h.started(s('1')); h.fault({ plugin: 'a', text: 'x' }); h.fault({ plugin: 'b', text: 'y' }); h.started(s('2')); assert.deepEqual(h.view().faults.map(f => f.plugin), ['b']);
});
test('judge: a chat that works on the second try is only a remark', () => {
  const r = judge(report(), report({ chats: [{ name: 'Talk', ms: 600, retried: 'Odd' }, { name: 'Write a file', ms: 700 }] }), { target: 'a' }); assert.equal(r.state, 'safe'); assert.match(r.points.join(), /second try.*Odd/);
});
test('start times: the last twelve real starts are kept, not changes while the app runs', () => {
  const dir = tempDir(); const h = makeHealth({ dir }); const state = { plugins: {}, settings: {}, failed: [], tools: 1 };
  for (let i = 1; i <= 14; i++) h.started({ ...state, startMs: i * 1000, boot: true }); h.started({ ...state, startMs: 99 });
  const s = makeHealth({ dir }).view().starts; assert.equal(s.length, 12); assert.equal(s[0].ms, 3000); assert.equal(s.at(-1).ms, 14000);
});
