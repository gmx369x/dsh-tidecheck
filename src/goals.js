// The points that say what "done" means for a task. DeepSeek writes them, the user can change them, and a passing test decides about them.
export const TOOL = 'tidecheck_points';
const MAX = 5, LONG = 200;
const line = v => typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, LONG) : '';
const key = text => line(text).toLowerCase();

export function clean(list) {
  const found = [];
  for (const p of Array.isArray(list) ? list : []) {
    const text = line(typeof p === 'string' ? p : p?.text), test = line(p?.test);
    if (text && found.length < MAX && !found.some(f => key(f.text) === key(text))) found.push(test ? { text, test } : { text });
  }
  return found;
}

// A later call may name tests and add points. It never drops or rewords one, so the goal cannot be made easier afterwards.
export function merge(old, input) {
  if (old?.skipped) return old;
  if (!old?.points?.length) return { points: input };
  const points = old.points.map(p => { const same = input.find(n => key(n.text) === key(p.text)); return same?.test ? { ...p, test: same.test } : p; });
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
// 'tested': the named test exists, is not skipped, and the check that runs it passed. Whether it fits the point is for the user to judge, so the card shows its name.
export function outcome(points, { tests, results }) {
  const checks = results.filter(r => /^test\b/.test(r.id)).map(r => ({ folder: r.id.includes('@') ? r.id.slice(r.id.indexOf('@') + 1) + '/' : '', ok: r.status === 'passed' }));
  return points.map(p => {
    const covered = p.test && [...tests].some(([file, text]) => {
      const mine = checks.filter(c => file.startsWith(c.folder)); return mine.length > 0 && mine.every(c => c.ok) && runs(text, p.test);
    });
    return { ...p, state: covered ? 'tested' : 'open' };
  });
}

export const goalTool = ({ set }) => ({
  name: TOOL,
  description: 'Say what "done" means for a coding task. Call it once, before you change project files: 1 to 5 short points the user can check, in the language of the user. When tests exist, call it again with the same texts and, for each point, the exact name of the test that shows it. Do not use it for questions, chat or tiny edits. The user sees the points and can change them. TideCheck decides itself which points a passing test covers. This is not a goal that keeps working by itself: it starts nothing.',
  parameters: {
    type: 'object', additionalProperties: false, required: ['points'],
    properties: { points: { type: 'array', description: '1 to 5 points', items: {
      type: 'object', additionalProperties: false, required: ['text'],
      properties: { text: { type: 'string', description: 'What must be true at the end, in one sentence' }, test: { type: 'string', description: 'Exact name of a test that shows it' } },
    } } },
  },
  output: { schema: { type: 'string' }, render: (_args, value) => [{ type: 'text', text: value }] },
  async execute(args, exec) {
    const points = clean(args?.points);
    if (!points.length) return 'Give at least one point with a text.';
    const now = await set(exec?.agent, points);
    if (!now) return 'Points are not needed here. Go on with the task.';
    if (now.skipped) return 'The user does not want points for this task. Go on without them.';
    return `The user sees these points${now.edited ? ', which the user changed' : ''}:\n${now.points.map((p, i) => `${i + 1}. ${p.text}${p.test ? ` (test: ${p.test})` : ''}`).join('\n')}`;
  },
});
