// The second opinion with functions that read and write files.
import { tempDir } from './temp.js';
import test from 'node:test'; import assert from 'node:assert/strict'; import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, readdirSync, writeFileSync } from 'node:fs'; import { dirname, join } from 'node:path';
import { takesFile, readFiles, twins, lacking } from '../src/files.js'; import { functionsIn, brief, readExamples, answersOf, opinion, compare, callText, codeSays, otherSays } from '../src/second.js';
import { makeEngine } from '../src/engine.js'; import { runCheck } from '../src/run.js';

const py = { skip: spawnSync('python', ['--version']).status !== 0 }, subprocess = { spawn: async spec => { const c = spawn(spec.argv[0], spec.argv.slice(1), { cwd: spec.cwd, env: { ...process.env, ...spec.env, NODE_TEST_CONTEXT: undefined }, windowsVerbatimArguments: true, windowsHide: true, signal: spec.signal }), out = { stdout: '', stderr: '' }; for (const k of ['stdout', 'stderr']) c[k].on('data', d => { out[k] += d; }); return { collected: Object.fromEntries(['stdout', 'stderr'].map(k => [k, { readFrom: () => ({ text: out[k] }) }])), done: new Promise((ok, no) => { c.on('error', no); c.on('close', code => ok({ exitCode: code })); }) }; } };
const put = (root, files) => { for (const [f, t] of Object.entries(files)) { mkdirSync(dirname(join(root, f)), { recursive: true }); writeFileSync(join(root, f), t); } };
const world = files => { const root = tempDir(), temp = tempDir(); put(root, files); return async list => { const got = await answersOf({ root, temp, examples: list, run: (k, cwd) => runCheck(subprocess, k, { cwd, timeoutMs: 20e3 }) }); assert.deepEqual(readdirSync(temp), []); assert.equal(readdirSync(root).length, Object.keys(files).length); return got; }; };
// Like the user's real code: it refuses the mark of Excel and an empty line at the end.
const BILL = fixed => `import csv
from decimal import Decimal, InvalidOperation
def read_bill(csv_path):
    """Read units and price. The CSV must have a header row "units,price" and one data row. SECRET-NOT"""
    with open(csv_path, newline="", encoding="${fixed ? 'utf-8-sig' : 'utf-8'}") as f: rows = ${fixed ? '[r for r in csv.reader(f) if r]' : 'list(csv.reader(f))'}
    if not rows or rows[0] != ["units", "price"]: raise ValueError("The first line must be units,price")
    if len(rows) != 2: raise ValueError("Exactly one line of data is needed")
    try: return Decimal(rows[1][0]), Decimal(rows[1][1])
    except InvalidOperation: raise ValueError("Numbers are needed") from None
def bill_from_csv(csv_path, output_csv=None):
    """Read a bill like read_bill and return units times price."""
    units, price = read_bill(csv_path); total = units * price
    if output_csv:
        with open(output_csv, "w", newline="") as f: csv.writer(f).writerows([["total"], [total]])
    return total
def plain(units): return units  # HIDDEN-CODE
`;
const OK = 'units,price\n250,0.20\n', EXAMPLES = [
  { function: 'bill_from_csv', args: ['in.csv', 'out.csv'], files: { 'in.csv': OK }, holds: { 'out.csv': [50] }, expect: 50, rules: [1], why: '250 times 0.20' },
  { function: 'read_bill', args: ['bad.csv'], fine: ['in.csv'], files: { 'bad.csv': 'units,price\nabc,0.20\n', 'in.csv': OK }, error: true, rules: [2], why: 'text' }];

test('files: which functions take one, and what they say about it', () => {
  for (const s of ['csv_path', 'x, inputFile: str', 'path="a"', '{ file, n }']) assert.ok(takesFile(s), s); for (const s of ['units, price', 'profile', 'filed', '']) assert.ok(!takesFile(s), s);
  const f = functionsIn('bill.py', BILL()); assert.match(f[0].about, /header row "units,price"/); assert.equal(f.find(x => x.name === 'plain').about, undefined);
  assert.match(functionsIn('a.mjs', '/** other */\nconst z = 1;\n/**\n * Reads "a;b".\n */\nexport function load(filePath) {}\n/** Not about a file */\nexport function add(a) {}\n').map(x => x.about).join('|'), /^Reads "a;b"\.\|$/);
  const b = brief(['Read a bill from a CSV file'], f); assert.match(b.text, /header row/); assert.match(b.system, /"files":/); assert.doesNotMatch(b.text, /HIDDEN-CODE|SECRET-CODE|InvalidOperation/); assert.doesNotMatch(b.system, /that need files/);
  const n = brief(['Add'], [{ file: 'a.py', name: 'f', inputs: 'a' }]); assert.doesNotMatch(n.system, /"files":/); assert.match(n.system, /need files/);
});
test('files: only small files with plain names are taken, and no path outside', () => {
  const F = functionsIn('bill.py', BILL()), read = e => readExamples(JSON.stringify({ examples: [{ function: 'bill_from_csv', expect: 1, ...e }] }), F).length;
  assert.equal(read({ args: ['in.csv'], files: { 'in.csv': OK } }), 1); assert.equal(read({ args: ['in.csv', 'o.csv'], files: { 'in.csv': OK }, holds: { 'o.csv': ['50.00'] }, expect: undefined }), 1);
  for (const e of [{ args: ['../in.csv'], files: { '../in.csv': OK } }, { args: ['C:\\Windows\\x.csv'] }, { args: ['/etc/passwd'] }, { args: ['~/x'] }, { args: ['..'] }, { args: ['a/b.csv'], files: { 'a/b.csv': OK } }, { args: ['in.csv'], files: { 'in.csv': 5 } }, { args: ['in.csv'], files: { 'in.csv': 'x'.repeat(2000) } }, { args: ['in.csv'], files: { 'other.csv': OK } }, { args: ['o.csv'], holds: { 'o.csv': ['abc'] } }, { args: ['in.csv'], files: { 'in.csv': OK }, holds: { 'in.csv': [1] } }]) assert.equal(read(e), 0, JSON.stringify(e).slice(0, 90));
  assert.ok(readFiles({ args: ['/api/x'] }, 'url'));
});
test('files: Python code reads and writes them in the copy', py, async () => {
  const run = world({ 'bill.py': BILL() }), F = functionsIn('bill.py', BILL()), list = await compare(readExamples(JSON.stringify({ examples: EXAMPLES }), F), run);
  assert.deepEqual(list.map(e => e.verdict), ['yes', 'yes']); assert.match(list[0].got.files['out.csv'], /^total\r?\n50/); assert.equal(callText(list[0]), 'bill_from_csv(csv_path = "in.csv", output_csv = "out.csv"), where in.csv is "units,price ⏎ 250,0.20"');
  const miss = await run([{ file: 'bill.py', name: 'read_bill', args: ['in.csv'], files: { 'in.csv': '' } }, { file: 'bill.py', name: 'read_bill', args: ['none.csv'] }]); assert.match(miss[0].error, /first line must be/); assert.match(miss[1].error, /FileNotFoundError/);
  const [wrong] = await compare([{ ...list[0], holds: { 'out.csv': [51] } }], run); assert.equal(wrong.verdict, 'no'); assert.equal(lacking(wrong, wrong.got), 'out.csv'); assert.match(codeSays(wrong), /^50 and out\.csv with "total ⏎ 50/); assert.equal(otherSays(wrong), '50 and out.csv with 51');
});
test('files: JavaScript code reads and writes them in the copy', async () => {
  const code = 'import { readFileSync, writeFileSync } from "node:fs";\n/** Reads JSON such as {"n":1}. */\nexport function load(filePath, outFile) { const n = JSON.parse(readFileSync(filePath, "utf8")).n; if (outFile) writeFileSync(outFile, String(n * 2)); if (n < 0) throw new Error("bad " + filePath); return n; }\n';
  const run = world({ 'a.mjs': code }), F = functionsIn('a.mjs', code), ex = [{ function: 'load', args: ['in.json', 'o.txt'], files: { 'in.json': '{"n":4}' }, holds: { 'o.txt': [8] }, expect: 4 }, { function: 'load', args: ['b.json'], files: { 'b.json': '{"n":-1}' }, error: true }], list = await compare(readExamples(JSON.stringify({ examples: ex }), F), run);
  assert.deepEqual(list.map(e => [e.verdict, e.got.value ?? e.got.error]), [['yes', 4], ['yes', 'Error: bad b.json']]);
  assert.deepEqual(twins(list), []); const txt = { ...list[0], args: ['in.txt'], files: { 'in.txt': 'a b\n' } }; assert.deepEqual(twins([txt]).map(e => e.twin), ['mark', 'windows']); assert.match(callText(twins([txt])[0]), /saved with a hidden mark/);
});
test('files: a file the code does not accept may only have the wrong form, so nothing is claimed', py, async () => {
  const run = world({ 'bill.py': BILL() }), F = functionsIn('bill.py', BILL()), e = (text, more) => ({ function: 'bill_from_csv', args: ['in.csv'], files: { 'in.csv': text }, expect: 50, ...more }), go = async (...l) => (await compare(readExamples(JSON.stringify({ examples: l }), F), run)).map(x => x.verdict);
  assert.deepEqual(await go(e('Units;Price\n250;0.20\n')), ['unsure']); assert.deepEqual(await go(e('Units;Price\n250;0.20\n'), e(OK)), ['no', 'yes']); assert.deepEqual(await go(e(OK, { expect: 51 })), ['no']);
});
test('files: the same file from Excel, and with an empty line, must give the same answer', py, async () => {
  const think = async b => JSON.stringify({ examples: EXAMPLES }), go = fixed => opinion({ words: ['Read a bill from a CSV file'], points: ['A', 'B'], functions: functionsIn('bill.py', BILL(fixed)), answers: world({ 'bill.py': BILL(fixed) }), think });
  const list = await go(false); assert.deepEqual(list.map(e => [e.twin, e.verdict]), [[undefined, 'yes'], [undefined, 'yes'], ['mark', 'no'], ['line', 'no'], ['windows', 'yes']]); assert.deepEqual(list.rules, { total: 2, missed: [] }); assert.match(callText(list[2]), /saved by Excel as "CSV UTF-8"/); assert.match(callText(list[3]), /empty line at the end/); assert.match(codeSays(list[2]), /first line must be/); assert.match(otherSays(list[2]), /^50/);
  assert.deepEqual((await go(true)).map(e => e.verdict), ['yes', 'yes', 'yes', 'yes', 'yes']);
});
test('files: a limit inside a file counts', async () => {
  const F = functionsIn('bill.py', BILL()), asked = [], ex = u => ({ function: 'bill_from_csv', args: ['in.csv'], files: { 'in.csv': `units,price\n${u},1\n` }, expect: u });
  await opinion({ words: ['the first 100 units'], functions: F, answers: async l => l.map(e => ({ value: e.expect })), think: async b => { asked.push(b.text); return JSON.stringify({ examples: [ex(100), ex(101)] }); } }); assert.equal(asked.length, 1);
});
test('whole task: the user sees the Excel file as a question, DeepSeek fixes it, and it is checked again', py, async () => {
  const root = tempDir(), asked = [], steers = [], logs = [], session = { id: 's1', header: { cwd: root } }; const T = `import unittest, os\nfrom bill import bill_from_csv\nclass T(unittest.TestCase):\n    def test_a(self):\n        with open("t.csv", "w") as f: f.write("units,price\\n2,3\\n")\n        try: self.assertEqual(bill_from_csv("t.csv"), 6)\n        finally: os.remove("t.csv")\n`;
  put(root, { 'bill.py': '', 'test_bill.py': T }); const agent = { session, inbox: { nextStep: [] }, steer: m => steers.push(m.content[0].text) };
  const engine = makeEngine({ dir: tempDir(), config: { mistakes: false }, log: t => logs.push(t), subprocess, ask: async q => { asked.push(q); return q.questions ? q.questions.map(x => x.options[0]) : 'Allow and run'; }, think: async () => ({ text: JSON.stringify({ examples: EXAMPLES }), usage: { inputTokens: 1000, outputTokens: 1000 }, model: 'deepseek-v4-pro' }) });
  const stop = () => engine.stopping({ agent, turn: 1, signal: new AbortController().signal }); await engine.step({ agent, turn: 1, step: 1, messages: [{ id: '1', source: { kind: 'user' }, content: [{ type: 'text', text: 'Add an option to read the units and the price from a CSV file' }] }] }); put(root, { 'bill.py': BILL(false) }); await stop();
  const q = asked[1].questions; assert.equal(q.length, 2); assert.deepEqual(q.map(x => x.question), ['Should bill_from_csv also read files that Excel saves as "CSV UTF-8"?', 'Should bill_from_csv also read files with an empty line at the end?']); assert.match(q[0].options[0], /^Yes, with the same result: 50/); assert.match(q[0].options[1], /^No, leave it: an error/); assert.match(q[0].detail, /Now the code gives an error/); assert.match(q[0].detail, /hidden mark/); assert.doesNotMatch(q[0].detail, /worked this out twice/);
  assert.equal(steers.length, 1); assert.match(steers[0], /U\+FEFF[\s\S]*must give 50/); await engine.step({ agent, turn: 1, step: 2, messages: [] }); put(root, { 'bill.py': BILL(true) }); await stop();
  const c = engine.cards('s1')[1]; assert.equal(c.state, 'passed'); assert.ok(c.opinion.items.every(e => e.verdict === 'yes')); assert.equal(asked.length, 2); assert.deepEqual(logs, []); assert.deepEqual(readdirSync(root).filter(f => !/^(bill|test_bill)\.py$|__pycache__/.test(f)), []);
});
test('whole task: "No, leave it" is respected, and nothing is fixed', py, async () => {
  const root = tempDir(), steers = [], agent = { session: { id: 's1', header: { cwd: root } }, inbox: { nextStep: [] }, steer: m => steers.push(m.content[0].text) }; put(root, { 'bill.py': '', 'test_bill.py': 'import unittest\nfrom bill import plain\nclass T(unittest.TestCase):\n    def test_a(self): self.assertEqual(plain(1), 1)\n' });
  const engine = makeEngine({ dir: tempDir(), config: { mistakes: false }, subprocess, ask: async q => q.questions ? q.questions.map(x => x.options[1]) : 'Allow and run', think: async () => ({ text: JSON.stringify({ examples: EXAMPLES }), usage: { inputTokens: 1000, outputTokens: 1000 }, model: 'deepseek-v4-pro' }) });
  await engine.step({ agent, turn: 1, step: 1, messages: [{ id: '1', source: { kind: 'user' }, content: [{ type: 'text', text: 'Add an option to read the units and the price from a CSV file' }] }] }); put(root, { 'bill.py': BILL(false) }); await engine.stopping({ agent, turn: 1, signal: new AbortController().signal });
  const c = engine.cards('s1')[1]; assert.equal(steers.length, 0); assert.equal(c.state, 'passed'); assert.deepEqual(c.opinion.items.filter(e => e.twin && e.verdict === 'no').map(e => e.choice), ['code', 'code']);
});
