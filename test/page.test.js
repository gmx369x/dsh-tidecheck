// Web pages, opened in the real Microsoft Edge from small example files.
import { tempDir } from './temp.js';
import test from 'node:test'; import assert from 'node:assert/strict'; import { spawn } from 'node:child_process';
import { mkdirSync, readdirSync, writeFileSync } from 'node:fs'; import { dirname, join } from 'node:path';
import { cleanTests, describe, findPages, isPlain, serve, tryPages, wantsOffline } from '../src/page.js'; import { edge } from '../src/screen.js';

export const subprocess = { spawn: async spec => {
  const c = spawn(spec.argv[0], spec.argv.slice(1), { cwd: spec.cwd, windowsHide: true, stdio: 'ignore', signal: spec.signal });
  return { done: new Promise(ok => { c.on('error', () => ok({ exitCode: null })); c.on('close', code => ok({ exitCode: code })); }) };
} };
const put = (root, files) => { for (const [f, t] of Object.entries(files)) { mkdirSync(dirname(join(root, f)), { recursive: true }); writeFileSync(join(root, f), t); } };
const html = (body, script = '', head = '') => `<!doctype html><html><head><title>x</title>${head}</head><body>${body}<script>${script}</script></body></html>`;
const needsEdge = { skip: !edge() };
const go = async (files, { tests, ...more } = {}) => {
  const root = tempDir(), temp = tempDir(); put(root, files); const pages = await findPages(root, Object.keys(files)), good = Object.fromEntries(Object.entries(tests ?? {}).map(([f, l]) => { const c = cleanTests(l); assert.deepEqual(c.wrong, []); return [f, c.tests]; }));
  const r = await tryPages({ subprocess, root, pages, temp, tests: good, ...more }); assert.deepEqual(readdirSync(temp), []); return r;
};

test('pages: finds plain pages and leaves templates and built pages alone', async () => {
  assert.ok(isPlain('<!DOCTYPE html><p>x')); for (const t of ['<p>part</p>', '<html>{{ name }}</html>', '<html><script type="module" src="/src/main.tsx"></script></html>', '<html><% x %></html>']) assert.ok(!isPlain(t), t);
  assert.ok(isPlain('<html><script>const a = `{{x}}`</script></html>'));
  const root = tempDir(); put(root, { 'site/index.html': html('<button>a</button><link rel=stylesheet href="css/a.css">'), 'site/css/a.css': 'a{}', 'site/sub/two.html': html('<script src="../app.js"></script>'), 'site/app.js': 'onclick=1', 'other.html': html('x'), 'lone.js': '1' });
  assert.deepEqual((await findPages(root, ['site/css/a.css'])).map(p => p.file), ['site/index.html']); assert.deepEqual(await findPages(root, ['lone.js']), []);
  assert.deepEqual(await findPages(root, ['site/sub/two.html', 'other.html']), [{ file: 'site/sub/two.html', site: 'site', lively: true }, { file: 'other.html', site: '', lively: false }]);
});
test('page tests: only plain steps are taken, and each problem is named', () => {
  const { tests, wrong } = cleanTests([{ name: 'ok', steps: [{ do: 'click', on: '#a', evil: 1 }, { do: 'check', on: '#b', is: 'equals', value: 3 }] }, { name: 'none', steps: [{ do: 'click', on: '#a' }] }, { name: 'idle', steps: [{ do: 'check', on: 'a', is: 'same' }] }, { name: 'js', steps: [{ do: 'eval' }] }, { steps: [] }]);
  assert.deepEqual(tests, [{ name: 'ok', steps: [{ do: 'click', on: '#a' }, { do: 'check', on: '#b', is: 'equals', value: '3' }] }]); assert.equal(wrong.length, 4); assert.match(wrong.join(), /checks nothing.*does nothing.*unknown step "eval".*no name/);
  assert.equal(describe({ steps: [{ do: 'hold', on: '#c', ms: 1000 }, { do: 'check', on: '#c', read: 'data-well', is: 'equals', value: 'on' }, { do: 'release' }] }), 'Hold the left button still on #c for 1 s, then see that data-well of #c is "on", then let go');
  for (const t of ['100% offline', 'a self-contained file', 'no external libraries', 'works without the internet']) assert.ok(wantsOffline(t), t); assert.ok(!wantsOffline('a page for my shop'));
});
test('the small server gives only this folder, and only to this PC\'s own page', async () => {
  const root = tempDir(); put(root, { 'site/a b.html': 'hello', 'site/.env': 'key', 'secret.txt': 'no' }); const s = await serve(join(root, 'site')), get = (p, o) => fetch(s.origin + p, o).then(async r => [r.status, await r.text()]);
  try {
    assert.deepEqual(await get('/a%20b.html'), [200, 'hello']); for (const p of ['/.env', '/%2e%2e/secret.txt', '/..%2fsecret.txt', '/..%5csecret.txt', '/none', '/']) assert.equal((await get(p))[0], 404, p); assert.equal((await get('/a%20b.html', { method: 'POST' }))[0], 403);
    assert.equal((await fetch(s.origin.replace('127.0.0.1', 'localhost') + '/a%20b.html').catch(() => ({ status: 403 }))).status, 403);
  } finally { s.close(); }
});
test('a good page passes, and broken ones say why', needsEdge, async () => {
  const one = async (files, more) => { const { results } = await go(files, more); return [results[0].status, results[0].output]; };
  assert.deepEqual(await one({ 'index.html': html('<h1>Hello</h1>', 'alert("hi")') }), ['passed', '']);
  let r = await one({ 'index.html': html('<h1>Hello</h1>', '\nconst a = ;') }); assert.equal(r[0], 'failed'); assert.match(r[1], /SyntaxError.*index\.html, line 2/);
  r = await one({ 'index.html': html('<h1>Hello</h1>', 'setTimeout(() => nothing.here(), 50)') }); assert.match(r[1], /nothing is not defined/);
  r = await one({ 'index.html': html('<h1>Hello</h1><img src="cat.png">') }); assert.match(r[1], /missing: cat\.png/);
  r = await one({ 'index.html': html('') }); assert.match(r[1], /stays empty/);
});
test('a page that must work offline may not use the internet', needsEdge, async () => {
  const files = { 'index.html': html('<h1>Hello</h1><img src="https://example.invalid/a.png">') };
  assert.match((await go(files, { offline: true })).results[0].output, /example\.invalid/); assert.equal((await go(files)).results[0].status, 'passed');
});
const PAGE = html('<button id="b">Add</button><p id="n">0</p><input id="t"><p id="say"></p><input id="r" type="range" max="10" value="1"><p id="rv">1</p><canvas id="c" width="400" height="200" style="background:#eee"></canvas><p id="thrown">0</p><p id="k">run</p><p id="clock">0</p>', `
  const $ = i => document.getElementById(i), c = $('c'); let n = 0, thrown = 0, press, paused = false, t = 0;
  $('b').onclick = () => { $('n').textContent = ++n; }; $('t').oninput = e => { $('say').textContent = 'Hello ' + e.target.value; }; $('r').oninput = e => { $('rv').textContent = e.target.value; };
  addEventListener('keydown', e => { if (e.code === 'Space') paused = !paused; }); setInterval(() => { if (!paused) $('clock').textContent = ++t; }, 100);
  c.onpointerdown = e => { press = { x: e.clientX, t: performance.now() }; HOLD };
  c.onpointermove = e => { if (press && performance.now() - press.t > 260) { press.well = true; c.dataset.well = 'on'; } };
  c.onpointerup = e => { if (!press.well && Math.abs(e.clientX - press.x) > 20) $('thrown').textContent = (thrown += 46); c.dataset.well = 'off'; press = undefined; };`);
const TESTS = [
  { name: 'adds one', steps: [{ do: 'click', on: '#b' }, { do: 'check', on: '#n', is: 'equals', value: '1' }] },
  { name: 'greets', steps: [{ do: 'type', on: '#t', text: 'Zoë' }, { do: 'check', on: '#say', is: 'contains', value: 'Hello Zoë' }] },
  { name: 'slider', steps: [{ do: 'set', on: '#r', text: '7' }, { do: 'check', on: '#rv', is: 'more' }] },
  { name: 'pause', steps: [{ do: 'key', key: 'Space' }, { do: 'wait', ms: 200 }, { do: 'check', on: '#clock', is: 'same' }] },
  { name: 'hold makes a well', steps: [{ do: 'hold', on: '#c', ms: 800 }, { do: 'check', on: '#c', read: 'data-well', is: 'equals', value: 'on' }, { do: 'release' }] },
  { name: 'drag throws', steps: [{ do: 'drag', on: '#c', at: [.2, .5], to: [.7, .5] }, { do: 'check', on: '#thrown', is: 'more' }] },
  { name: 'proves nothing', steps: [{ do: 'click', on: '#b' }, { do: 'check', on: '#k', is: 'equals', value: 'run' }] },
];
test('plays a page like a person: finds a hold that needs movement and a drag that only works quickly', needsEdge, async () => {
  const { results, about } = await go({ 'index.html': PAGE.replace('HOLD', '') }, { tests: { 'index.html': TESTS } });
  assert.deepEqual(about.map(a => [a.name, a.ok, a.easy]), [['adds one', true, undefined], ['greets', true, undefined], ['slider', true, undefined], ['pause', true, undefined], ['hold makes a well', false, undefined], ['drag throws', false, undefined], ['proves nothing', true, true]]);
  assert.equal(results[1].status, 'failed'); assert.equal(results[1].summary, '2 failed, 5 passed'); assert.match(results[1].output, /hold makes a well: step 2 .*it shows nothing/); assert.match(results[1].output, /drag throws: .*only with a slow drag, the quick one works/);
});
test('a click that something covers, or that hits nothing, fails', needsEdge, async () => {
  const say = async (body, on) => (await go({ 'index.html': html(body) }, { tests: { 'index.html': [{ name: 'a', steps: [{ do: 'click', on }, { do: 'check', on: 'body', is: 'changed' }] }] } })).results[1].output;
  assert.match(await say('<button id=b>x</button><div id=over style="position:fixed;inset:0"></div>', '#b'), /covered by div#over/); assert.match(await say('<p>x', '#zz'), /no #zz on the page/); assert.match(await say('<p>x<b id=h hidden>', '#h'), /cannot be seen/);
});
test('a page that hangs, and a stop in the middle, both end and leave nothing behind', needsEdge, async () => {
  const stop = new AbortController(); setTimeout(() => stop.abort(), 1500);
  const r = await go({ 'index.html': PAGE.replace('HOLD', '') }, { tests: { 'index.html': TESTS }, signal: stop.signal }); assert.equal(r.results.at(-1).status, 'stopped');
  const t = await go({ 'index.html': html('<p>x', 'while (true) {}') }, { maxMs: 5000 }); assert.match(t.results.at(-1).status, /timeout|failed/);
  assert.equal((await go({ 'index.html': html('<p>x') }, { program: 'C:/none/msedge.exe', maxMs: 1500 })).results[0].status, 'missing');
});
test('waits until the page has filled in its numbers', needsEdge, async () => {
  const page = html('<button id="b">+</button><p id="n">— items</p>', "let n; setTimeout(() => { n = 5; show(); }, 1100); const show = () => document.getElementById('n').textContent = n + ' items'; document.getElementById('b').onclick = () => { n++; show(); };");
  const { about } = await go({ 'index.html': page }, { tests: { 'index.html': [{ name: 'a', steps: [{ do: 'click', on: '#b' }, { do: 'check', on: '#n', is: 'more' }] }] } }); assert.deepEqual(about.map(a => [a.ok, a.easy]), [[true, undefined]]);
});
