import { tempDir } from './temp.js';
import test from 'node:test'; import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, utimesSync, writeFileSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path';
import { wrong } from '../src/probe.js';
import { bootFaults, named } from '../src/screen.js';
import { copyManifest, goodSpec, makeRehearsal, maskYaml, newest, ownFiles, targetOf, tidyUp } from '../src/rehearse.js';
const dir = () => tempDir();

test('mask: secrets go, everything else stays', () => {
  const y = maskYaml(['- id: llm', '  config:', '    apiKey: sk-SECRET1', '    maxTokens: 4000', '    useToken: true', '    keyboard:', '      undo: SECRET2', '      on: true', '    botTokens:', '    - SECRET3', '    - SECRET4', '    name: stays', '    inline: {password: "SECRET5", port: 5, token: SECRET6}', '    privateKey: |', '      SECRET7', '', '      SECRET8', '    after: stays2', '- id: token-meter', '  disabled: true'].join('\r\n'));
  assert.doesNotMatch(y, /SECRET/);
  for (const keep of ['maxTokens: 4000', 'useToken: true', 'on: true', 'name: stays', 'port: 5', 'after: stays2', '- id: token-meter', '  disabled: true', '    keyboard:']) assert.ok(y.includes(keep), keep);
});
test('spec: names and links only, never an option or a command', () => {
  for (const s of ['dsh-x', '@me/dsh-x', 'dsh-x@latest', '@me/dsh-x@1.2.3-rc.1', 'https://github.com/me/x', 'github:me/x#main', 'file:C:/a b/x.tgz']) assert.ok(goodSpec(s), s);
  for (const s of ['', '-x', '--config=x', 'a b', 'x;calc', 'x & calc', 'http://x.com/a', 'https://x.com/a b', '$(x)', '../x', 'file:C:/x', 5, null]) assert.ok(!goodSpec(s), String(s));
  assert.equal(targetOf('@me/dsh-x@1.2.3'), '@me/dsh-x'); assert.equal(targetOf('dsh-x'), 'dsh-x'); assert.equal(targetOf('https://github.com/me/x.git'), 'x'); assert.equal(targetOf('github:me/x#main'), 'x');
});
test('copy: runs as the web version, without the desktop part', () => {
  const m = copyManifest({ name: 'dsh-profile-desktop', dependencies: { a: '1' }, dsh: { profile: { bundles: ['@deepseek-ai/dsh-base', '@deepseek-ai/dsh-web-app', '@deepseek-ai/dsh-desktop-host', 'a'] } } });
  assert.deepEqual(m.dsh.profile.bundles, ['@deepseek-ai/dsh-base', '@deepseek-ai/dsh-web-app', 'a']); assert.equal(m.dependencies.a, '1');
});
test('tidy up: removes only old copies of our own', async () => {
  const d = dir(), old = new Date(Date.now() - 2 * 3600e3); for (const n of ['tidecheck-rehearsal-old', 'tidecheck-rehearsal-new', 'something-else']) mkdirSync(join(d, n));
  for (const n of ['tidecheck-rehearsal-old', 'something-else']) utimesSync(join(d, n), old, old);
  await tidyUp(d); assert.deepEqual(readdirSync(d).sort(), ['something-else', 'tidecheck-rehearsal-new']);
});

// The app is played by a script here, so every outcome can be tried quickly.
const REPORT = { started: true, startMs: 9000, tools: 5, failed: [], errors: [], chats: [{ name: 'Talk', ms: 5 }], plugins: { a: '1.0.0' } };
function stage({ after = REPORT, install = 0, hang } = {}) {
  const profile = dir(), temp = dir(), own = dir(), calls = []; let added = false;
  mkdirSync(join(profile, 'node_modules')); writeFileSync(join(profile, 'node_modules', 'x'), '1');
  writeFileSync(join(profile, 'package.json'), JSON.stringify({ dependencies: { a: '1.0.0' }, dsh: { profile: { bundles: ['@deepseek-ai/dsh-base', '@deepseek-ai/dsh-web-app', 'a'] } } }));
  writeFileSync(join(profile, 'cordis.patch.yml'), '- id: one\n  config:\n    apiKey: SECRET\n');
  const subprocess = { async spawn({ argv, env, signal }) {
    calls.push({ argv, env }); let end; const done = new Promise(r => { end = r; }); signal.addEventListener('abort', () => end({ exitCode: null }), { once: true }); let text = '';
    if (argv[0] === 'robocopy.exe') end({ exitCode: 1 });
    else if (argv.includes('add')) { added = true; text = install ? 'ERR_PNPM_NO_MATCHING_VERSION No matching version' : ''; end({ exitCode: install }); }
    else if (argv.includes('web')) {
      const yml = readFileSync(join(env.DSH_HOME, 'profiles', 'web', 'cordis.patch.yml'), 'utf8'); calls.at(-1).yml = yml;
      const { report, quick } = JSON.parse(yml.match(/^ {4}- (\{.*\})$/m)[1]).config, value = added ? after : REPORT; text = 'dsh web: http://127.0.0.1:5/?token=t';
      if (hang && added) {} else if (value === 'crash') { text = 'starting\nError: Boom at start'; end({ exitCode: 1 }); }
      else writeFileSync(report, JSON.stringify(quick ? { started: true, startMs: value.startMs, chats: [] } : value));
    }
    return { done, collected: { stdout: { readFrom: () => ({ text }) }, stderr: { readFrom: () => ({ text: '' }) } } };
  } };
  const r = makeRehearsal({ subprocess, profile, dir: own, temp, node: 'node', cli: 'cli.js', screen: async () => ({ tested: true, errors: [] }), times: hang ? { start: 900 } : {} });
  return { r, calls, temp, profile, go: async (spec = 'a@latest') => { assert.ok(r.start(spec)); await r.done(); return r.state().result; } };
}
const better = { ...REPORT, plugins: { a: '1.1.0' } };
test('rehearsal: a good version', async () => {
  const s = stage({ after: better }), out = await s.go(); assert.equal(out.state, 'safe'); assert.equal(out.from, '1.0.0'); assert.equal(out.to, '1.1.0');
  assert.deepEqual(readdirSync(s.temp), []); assert.ok(!s.calls.some(c => c.yml?.includes('SECRET')));
  for (const c of s.calls.filter(c => c.argv[0] === 'node')) assert.ok(c.env.DSH_HOME.startsWith(s.temp));
  const before = s.calls.filter(c => c.yml).length; await s.go(); assert.equal(s.calls.filter(c => c.yml).length - before, 1, 'today is remembered');
});
test('rehearsal: crash, hang, no download, same version', async () => {
  const crash = await stage({ after: 'crash' }).go(); assert.equal(crash.state, 'broken'); assert.match(crash.points[0], /Boom at start/);
  const hang = await stage({ hang: true }).go(); assert.equal(hang.state, 'broken'); assert.match(hang.points[0], /did not finish/);
  const none = await stage({ install: 1 }).go(); assert.equal(none.state, 'untested'); assert.match(none.points[0], /No matching version/);
  assert.match((await stage().go()).points[0], /already have/);
});
test('rehearsal: stop cleans up, and only one runs at a time', async () => {
  const s = stage({ hang: true }); s.r.start('a'); assert.equal(s.r.start('a'), false); await new Promise(r => setTimeout(r, 200)); await s.r.stop();
  assert.equal(s.r.state().running, false); assert.equal(s.r.state().stopped, true); assert.equal(s.r.state().result, undefined); assert.deepEqual(readdirSync(s.temp), []);
});
test('screen: the app\'s own list of parts that did not start is read', () => {
  assert.deepEqual(bootFaults('web boot: warning: 2 entries did not activate\n@me/dsh-x: failed: TypeError: bad\ntc-b: failed: Error: no: way'), [{ plugin: '@me/dsh-x', text: 'TypeError: bad' }, { plugin: 'tc-b', text: 'Error: no: way' }]);
  assert.deepEqual(bootFaults('something else'), []);
});
test('screen: one file with many plugins never blames a name in its address', () => {
  assert.equal(named('http://x/plugins/??a-x/client.js,b-y/client.js&rev=1', ['a-x', 'b-y']), undefined);
  assert.equal(named('http://x/plugins/%40me/dsh-x/client.js?rev=1', ['dsh-x', '@me/dsh-x']), '@me/dsh-x');
  assert.equal(named('http://x/plugins/dsh-x-y/client.js', ['dsh-x', 'dsh-x-y']), 'dsh-x-y'); assert.equal(named('Error in dsh-xy', ['dsh-x']), undefined);
});
test('rehearsal: nothing that plugins left behind reaches the next start', async () => {
  const s = stage({ after: better }), seen = []; const spawn = s.calls.push.bind(s.calls);
  s.calls.push = c => { if (c.argv.includes('web') && c.argv.includes('--no-open')) { seen.push(readdirSync(c.env.DSH_HOME).filter(n => n === 'undo-snapshots').length); mkdirSync(join(c.env.DSH_HOME, 'undo-snapshots')); } return spawn(c); };
  assert.equal((await s.go()).state, 'safe'); assert.ok(seen.length >= 3); assert.deepEqual([...new Set(seen)], [0]);
});
test('copy: never shares files with the real setup', () => {
  assert.equal(ownFiles('nodeLinker: hoisted\r\npackageImportMethod: hardlink\nx:\n  - 1\n'), 'nodeLinker: hoisted\nx:\n  - 1\npackageImportMethod: copy\n');
  assert.equal(ownFiles(undefined), 'packageImportMethod: copy\n');
});
test('newest: every plugin comes from the place it was installed from', () => {
  const deps = { a: '^1.0.0', '@me/b': '2.1.0', c: 'github:me/c', d: 'https://github.com/me/d', e: 'file:C:/x y/e-1.tgz', f: 'link:../f' };
  assert.deepEqual(newest('a', deps), { spec: 'a@latest' }); assert.deepEqual(newest('@me/b', deps), { spec: '@me/b@latest' });
  assert.deepEqual(newest('c', deps), { spec: 'github:me/c' }); assert.deepEqual(newest('d', deps), { spec: 'https://github.com/me/d' });
  for (const n of ['e', 'f']) assert.match(newest(n, deps).error, /from a file on this PC/);
  for (const n of ['unknown', 'constructor', undefined]) assert.match(newest(n, deps).error, /not in your plugin list/);
});

test('a plugin problem is told in words, in the old and the new form of the app', () => {
  assert.equal(wrong({ code: 'incompatible-version', incompatible: [{ name: 'a', version: '1.0.0', runtimeVersion: '0.4.0-rc.1', requirements: { 'engines.dsh': '<0.4.0-0' } }] }), 'This version does not work with DeepSeek Harness 0.4.0-rc.1, so the app switched it off. Look for an update of the plugin.');
  assert.match(wrong({ code: 'unsupported-platform', platforms: ['darwin'] }), /this kind of computer/); assert.match(wrong({ code: 'not-bundle' }), /missing or damaged/); assert.equal(wrong({ code: 'operation-error', diagnostic: 'Cannot find x\nmore' }), 'Cannot find x'); assert.equal(wrong('Old text'), 'Old text'); assert.equal(wrong(new Error('Old error')), 'Old error'); assert.doesNotMatch(wrong({}), /object/);
});
