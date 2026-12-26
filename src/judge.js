// Compares today's setup with the rehearsed one. Old problems are never blamed on the change.
const seconds = ms => `${Math.round(ms / 1000)} s`;
const TITLES = { safe: 'It works', slower: 'It works, but slower', broken: 'Do not install this', untested: 'Could not be tested' };
const key = f => `${f.plugin}\n${String(f.text).replace(/\d+/g, '#')}`;
const fresh = (before, after) => { const old = new Set((before ?? []).map(key)); return (after ?? []).filter(f => !old.has(key(f))); };
const name = f => f.plugin ?? 'A part of the app';

export function judge(before, after, { target }) {
  const result = (state, points, cause) => ({ state, title: TITLES[state], points, cause });
  if (!before?.started) return result('untested', ['Your setup of today did not start in the copy either, so there is nothing to compare with.']);
  if (!after.started) return result('broken', [after.late ? 'DeepSeek Harness did not finish starting with this version.' : `DeepSeek Harness does not start with this version.${after.output ? ` ${after.output}` : ''}`], target);
  const bad = [], notes = []; let cause;
  const blame = (f, text) => { bad.push(text); cause ??= f.plugin; };
  for (const f of fresh(before.failed, after.failed)) blame(f, `${name(f)} does not start. ${f.text}`);
  for (const c of after.chats) if (c.error && !before.chats.find(b => b.name === c.name)?.error) blame(c, `The pretend chat "${c.name}" failed. ${c.error}`);
  if (after.screen.tested && before.screen.tested) for (const f of fresh(before.screen.errors, after.screen.errors)) blame(f, `${name(f)} has a problem on the screen. ${f.text}`);
  const olds = (after.failed ?? []).filter(f => !fresh(before.failed, [f]).length);
  for (const f of olds) notes.push(`${name(f)} already had this problem before the change. ${f.text}`);
  if (bad.length) return result('broken', [...bad, ...notes], cause ?? target);
  const slow = (a, b, factor, least) => b > a * factor && b - a > least;
  const late = [];
  if (slow(before.startMs, after.startMs, 1.3, 5000)) late.push(`Starting took ${seconds(after.startMs)}, before it was ${seconds(before.startMs)}.`);
  for (const c of after.chats) { const b = before.chats.find(x => x.name === c.name); if (b && slow(b.ms, c.ms, 2, 2000)) late.push(`The pretend chat "${c.name}" took ${seconds(c.ms)}, before it was ${seconds(b.ms)}.`); }
  for (const c of after.chats) if (c.retried && !before.chats.find(b => b.name === c.name)?.retried) notes.push(`The pretend chat "${c.name}" worked only on the second try. ${c.retried}`);
  for (const f of fresh(before.errors, after.errors).slice(0, 3)) notes.push(`${name(f)} wrote a new error in the log, but everything kept working. ${f.text}`);
  const more = after.tools - before.tools;
  if (more) notes.push(`DeepSeek has to read ${Math.abs(more)} ${more > 0 ? 'more' : 'fewer'} ${Math.abs(more) === 1 ? 'tool' : 'tools'} in every chat.`);
  if (!after.screen.tested || !before.screen.tested) notes.push('The screen was not tested, because Microsoft Edge could not be used.');
  return result(late.length ? 'slower' : 'safe', [...late, ...notes], late.length ? target : undefined);
}
