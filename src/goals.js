// The points that say what "done" means for a task. DeepSeek writes them, the user can change them, and a passing test decides about them.
export const TOOL = 'tidecheck_points';
const MAX = 5, LONG = 200;
const line = v => typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, LONG) : '';
const key = text => line(text).toLowerCase();
// One test is kept as `test`, several as `tests`.
export const namesOf = p => p?.tests ?? (p?.test ? [p.test] : []);
const named = (text, names) => names.length > 1 ? { text, tests: names } : names.length ? { text, test: names[0] } : { text };
// How many things a point refuses, such as "negative price, quantity below 1, and percent outside 0..100". Other points count as one.
export const parts = text => !/\b(refus|reject|rais|invalid|not allowed|clear (\w+ )?error|error for)/i.test(text) ? 1
  : Math.max(1, text.split(/[,;]\s*(?:and\s+)?|\s+and\s+/i).filter(t => /\w/.test(t) && !/^\s*(gives?|shows?|returns?|raises?|prints?|says?|with|a clear)\b|\b(message|e\.g\.)/i.test(t)).length);

export function clean(list) {
  const found = [];
  for (const p of Array.isArray(list) ? list : []) {
    const text = line(typeof p === 'string' ? p : p?.text), names = [...new Set([...(Array.isArray(p?.tests) ? p.tests : []), p?.test].map(line).filter(Boolean))].slice(0, 8);
    if (text && found.length < MAX && !found.some(f => key(f.text) === key(text))) found.push(named(text, names));
  }
  return found;
}

// A later call may name tests and add points. It never drops or rewords one, so the goal cannot be made easier afterwards.
export function merge(old, input) {
  if (old?.skipped) return old;
  if (!old?.points?.length) return { points: input };
  const points = old.points.map(p => { const same = input.find(n => key(n.text) === key(p.text)); const names = namesOf(same); return names.length ? named(p.text, names) : p; });
  const extra = old.edited ? [] : input.filter(n => !old.points.some(p => key(p.text) === key(n.text)));
  return { ...old, points: [...points, ...extra].slice(0, MAX) };
}

const plain = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
function runs(text, name) {
  const words = [name, ...(/^[\w.:]+$/.test(name) ? [name.split(/\.|::/).at(-1)] : [])].filter(Boolean);
  for (const w of new Set(words)) for (const m of text.matchAll(new RegExp(`(["'\`])${plain(w)}\\1|\\b(?:def|func|fn)\\s+${plain(w)}\\b`, 'g'))) {
    const from = text.lastIndexOf('\n', m.index) + 1, end = text.indexOf('\n', m.index), here = text.slice(from, end < 0 ? undefined : end);
    const above = []; for (const l of text.slice(0, from).split('\n').slice(0, -1).reverse()) { if (!/^\s*[@#]/.test(l)) break; above.push(l); }
    if (!/\.(skip|todo)\b|\bx(it|test)\s*\(|\b(skip|todo)\s*:/.test(here) && !/skip|ignore|expectedFailure|xfail/i.test(above.join('\n'))) return true;
  }
  return false;
}
// A point that says only that all tests pass. DeepSeek cannot name one test for it, and TideCheck has just run them.
const ONLY = /^(all|the|a|an|every|each|full|whole|entire|complete|existing|new|old|unit|unittest|pytest|node|python|automated|project|projects|tests?|testsuite|suites?|still|must|should|will|pass|passes|passed|passing|succeeds?|green|is|are|be|runs?|with|without|and|any|errors?|failures?|no|zero|0|of|in|for)$/i;
export const wholeSuite = text => { const w = text.replace(/['’]s\b/g, '').split(/[^\p{L}\p{N}]+/u).filter(Boolean); return w.every(x => ONLY.test(x)) && w.some(x => /^(tests?|testsuite|suites?|unittest|pytest)$/i.test(x)) && w.some(x => /^(pass|passes|passed|passing|succeeds?|green)$/i.test(x)) && !/\bno (\w+ )?tests?\b/i.test(text); };
// 'tested': the named test exists, is not skipped, and the check that runs it passed. Whether it fits the point is for the user to judge, so the card shows its name.
// `failed` names the tests that noticed empty code. A test that also passes on empty code proves nothing about its point.
export function outcome(points, { tests, results, failed, idle = [] }) {
  const last = n => n.split(/\.|::/).at(-1), easy = n => idle.includes(n) || !!failed && !failed.some(f => f === n || /^[\w.:]+$/.test(n) && f === last(n));
  const checks = results.filter(r => /^test\b/.test(r.id)).map(r => ({ folder: r.id.includes('@') ? r.id.slice(r.id.indexOf('@') + 1) + '/' : '', ok: r.status === 'passed' }));
  return points.map(p => {
    if (checks.length && checks.every(c => c.ok) && wholeSuite(p.text)) return { ...p, state: 'tested', whole: true };
    const names = namesOf(p), covered = names.length > 0 && names.every(name => [...tests].some(([file, text]) => {
      const mine = checks.filter(c => file.startsWith(c.folder)); return mine.length > 0 && mine.every(c => c.ok) && runs(text, name);
    }));
    // One test for three things may check only the first of them.
    if (covered && names.length < parts(p.text)) return { ...p, state: 'open', parts: parts(p.text) };
    return covered && names.some(easy) ? { ...p, state: 'open', easy: true } : { ...p, state: covered ? 'tested' : 'open' };
  });
}

// Alphabets that people do not mix up with each other. A point in another one than the user writes in is no use to them.
const LETTERS = [['Chinese or Japanese', /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/gu], ['Korean', /\p{Script=Hangul}/gu], ['Russian', /\p{Script=Cyrillic}/gu], ['Arabic or Urdu', /\p{Script=Arabic}/gu], ['Hindi', /\p{Script=Devanagari}/gu], ['Greek', /\p{Script=Greek}/gu], ['Thai', /\p{Script=Thai}/gu], ['Hebrew', /\p{Script=Hebrew}/gu]];
const count = (text, re) => text.match(re)?.length ?? 0;
export function foreign(words, points) {
  const said = words.join('\n'), text = points.map(p => p.text).join('\n'); if (count(said, /\p{L}/gu) < 10) return undefined;
  for (const [name, re] of LETTERS) {
    if (count(text, re) >= 4 && !count(said, re)) return name;
    if (count(said, re) > count(said, /\p{L}/gu) * .3 && !count(text, re)) return 'another language';
  }
}

const GUIDE = `Before you write or change code for a task, first call ${TOOL} with 1 to 5 short points that say what must be true at the end. Say what the code does for the user, with at least one tricky value and its right result, not that a file or function exists. The user watches them on screen. Say one thing in each point. Do not write a point such as "all tests pass", because TideCheck checks that anyway. Write them in the language of the user's messages. When tests exist, call it again and name the tests for each point. Skip it for questions, chat and one-line edits.`;
// Sent once, and only when DeepSeek starts to write code without points.
export const REMINDER = `You started to write code without saying what "done" means. In your next step call ${TOOL} with 1 to 5 short points from the user's request, then go on with the task. Do not mention this reminder.`;
// Sent once at the end, about points that no test shows.
export const openPoints = (points, all) => ['No test shows these points yet:', ...points.map(p => `${all.indexOf(p) + 1}. ${p.text}`), `If a test already shows one, call ${TOOL} with the same point texts and the exact names of the tests. If not, add a small test for it. If no test can show it, leave it and tell the user in one short sentence what to look at. Do not change any other code.`].join('\n');
// The app's protected mode on Windows cannot write into folders that Python makes for one user only. DeepSeek lost minutes on it in two real tasks.
const TEMP = "\nIf you write tests in Python: do not use tempfile.TemporaryDirectory, tempfile.mkdtemp or pytest's tmp_path. In this app on Windows, writing into such a folder is denied, and it cannot be deleted. Use tempfile.mkstemp, or a file with a fixed name next to the test that the test removes.";
export const goalTool = ({ set, platform = process.platform, told = new Set() }) => ({
  name: TOOL,
  description: 'Shows the user what "done" means for a coding task: 1 to 5 short points they can check, in their language. Call it again with the same texts to add the exact names of the tests that show each point. The user can change the points. TideCheck decides itself which points a passing test covers. It starts nothing.',
  // Without this section the tool is one of about seventy in a long list, and DeepSeek overlooks it.
  guidance: { order: 'TOOL_GOAL', text: GUIDE, retirement: `The ${TOOL} tool is no longer available. Its guidance no longer applies.` },
  parameters: {
    type: 'object', additionalProperties: false, required: ['points'],
    properties: { points: { type: 'array', description: '1 to 5 points', items: {
      type: 'object', additionalProperties: false, required: ['text'],
      properties: { text: { type: 'string', description: 'What must be true at the end, in one sentence' }, tests: { type: 'array', items: { type: 'string' }, description: 'Exact names of the tests that show it. One for each thing the point says' } },
    } } },
  },
  output: { schema: { type: 'string' }, render: (_args, value) => [{ type: 'text', text: value }] },
  async execute(args, exec) {
    const points = clean(args?.points);
    if (!points.length) return 'Give at least one point with a text.';
    const now = await set(exec?.agent, points);
    if (!now) return 'Points are not needed here. Go on with the task.';
    if (now.foreign) return `These points are in ${now.foreign}, but the user does not write in that language. Call this again with the same points in the language of the user's messages, and answer the user in that language too.`;
    if (now.skipped) return 'The user does not want points for this task. Go on without them.';
    // Before the tests are written, once per chat.
    const id = exec?.agent?.session?.id, warn = platform === 'win32' && !!id && !told.has(id) && !now.points.some(p => namesOf(p).length); if (warn) told.add(id);
    const thin = now.points.filter(p => namesOf(p).length && namesOf(p).length < parts(p.text));
    return `The user sees these points${now.edited ? ', which the user changed' : ''}:\n${now.points.map((p, i) => `${i + 1}. ${p.text}${namesOf(p).length ? ` (${namesOf(p).length > 1 ? 'tests' : 'test'}: ${namesOf(p).join(', ')})` : ''}`).join('\n')}${thin.length ? `\nThese say more things than they name tests for: ${thin.map(p => now.points.indexOf(p) + 1).join(', ')}. If there is a test for each thing, call this again with all their names.` : ''}${warn ? TEMP : ''}`;
  },
});
