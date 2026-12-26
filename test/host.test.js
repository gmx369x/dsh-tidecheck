import { tempDir } from './temp.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { apply } from '../src/host.js';

// A small stand-in for the app. Like the real one, it refuses a new message while it is still recording an event.
function app({ config = {}, preset } = {}) {
  process.env.DSH_HOME = tempDir();
  const on = {}, a = { steers: [], refused: 0, recording: false };
  const listen = (name, fn) => { (on[name] ??= []).push(fn); };
  const services = { tools: { getAll: () => [], register: () => () => {} } };
  const ctx = { on: listen, subprocess: {}, logger: { warn() {}, exporter: () => () => {} }, events: { on: () => () => {} }, get: name => services[name], effect: run => { run(); },
    inject(names, start) { if (names.every(n => services[n])) start({ ...ctx, ...services }); } };
  const session = { id: 's1', header: { cwd: tempDir(), agentPreset: preset } };
  const agent = { session, ctx: { tools: { restrict() {} } }, inbox: { nextStep: [] }, steer(m) { if (a.recording) { a.refused++; throw Error('session append cannot reenter'); } a.steers.push(m); } };
  apply(ctx, config);
  a.begin = () => Promise.all(on['agent/pre-step'].map(fn => fn({ agent, step: 1, signal: new AbortController().signal }, () => ({ kind: 'go' }))));
  a.write = async (file, type = 'tool/ptc-dispatch') => {
    a.recording = true; for (const fn of on['session/event']) fn(session, { type, data: { name: 'write', arguments: { file_path: file, content: 'x' } } }); a.recording = false;
    await new Promise(r => setTimeout(r, 20));
  };
  return a;
}

test('the reminder waits until the app has recorded the step, and comes once', async () => {
  const a = app(); await a.begin();
  await a.write('C:/work/sum.js'); await a.write('C:/work/more.js');
  assert.equal(a.refused, 0); assert.equal(a.steers.length, 1);
  assert.match(a.steers[0].content[0].text, /tidecheck_points/);
});

test('no reminder in Deep PTC mode, with points switched off, or for a text file', async () => {
  for (const [options, file] of [[{ preset: 'deep-ptc' }, 'a.js'], [{ config: { points: false } }, 'a.js'], [{}, 'notes.md']]) {
    const a = app(options); await a.begin(); await a.write('C:/work/' + file);
    assert.equal(a.steers.length, 0);
  }
});
