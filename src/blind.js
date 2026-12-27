// Blind spots: what real use brings and nobody thinks of. TideCheck tries it itself, in a copy, without any AI. Everything here is only a warning.
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { mask, languageOf, harmful } from './mutate.js';
import { isTest } from './watch.js';
import { listFiles, makeCopy, dropCopy } from './copy.js';
import { agree, callText, functionsIn, namesIn, short } from './second.js';

const NAN = { tidecheck: 'nan' }, cut = (t, max) => t.length <= max ? t : t.slice(0, max - 1) + '…';
// From the most to the least common. `raw` means that only a confusing error counts, because an answer could be right.
const KINDS = { text: 'text instead of a number', blank: 'an empty field', date: 'a date that does not exist', field: 'a missing field', none: 'an empty list', zero: '0', semicolon: 'semicolons instead of commas, as Excel writes them in many countries', accent: 'an accent, saved by an older program', head: 'only its first line', nothing: 'an empty file', people: 'an accent and an emoji', twice: 'the same call twice', nan: '"nan" (not a number)' };
const VALUE = { text: '"abc"', blank: '""', nan: 'nan', zero: '0' };
const ORDER = Object.keys(KINDS), RAW_ONLY = new Set(['field', 'none', 'zero', 'accent', 'head', 'nothing', 'people']);

// Starts only from examples whose normal answer is known to be right.
export function probes(items, max = 80) {
  const found = [], seen = new Set();
  for (const e of items) {
    if (e.verdict !== 'yes' || e.error || e.twin) continue; const own = { ...e.files, ...e.holds };
    const add = (at, kind, more) => { const id = `${e.file} ${e.name} ${at}`; if (found.length >= max || seen.has(`${id} ${kind}`)) return; seen.add(`${id} ${kind}`); found.push({ file: e.file, name: e.name, inputs: e.inputs, args: e.args, ...(e.files ? { files: e.files } : {}), ...(e.holds ? { holds: e.holds } : {}), ...(Object.hasOwn(e, 'expect') ? { expect: e.expect } : {}), id, kind, ...more }); };
    // A program that only adds to a file may rightly do so twice.
    if (!e.holds) add('call', 'twice', { twice: true });
    e.args.forEach((v, i) => {
      const put = a => ({ args: e.args.map((x, k) => k === i ? a : x) });
      if (typeof v === 'number') { add(i, 'text', put('abc')); add(i, 'blank', put('')); add(i, 'nan', put(NAN)); if (v !== 0) add(i, 'zero', put(0)); }
      else if (Array.isArray(v)) { if (v.length) add(i, 'none', put([])); inside(i, v[0], x => put([x, ...v.slice(1)]), add); if (typeof v[0] === 'number') add(i, 'text', put(['abc', ...v.slice(1)])); }
      else if (fields(v).length) inside(i, v, put, add);
      else if (typeof v === 'string' && Object.hasOwn(e.files ?? {}, v)) table(v, e.files[v], (kind, text, more) => add(i, kind, { files: { ...e.files, [v]: text }, ...more }));
      else if (typeof v === 'string' && !Object.hasOwn(own, v)) { if (/^\d{4}-\d\d-\d\d$/.test(v)) add(i, 'date', put('2025-02-30')); else if (!/^[\d.,\s-]*$/.test(v)) add(i, 'people', put('Zoë 🎉')); }
    });
  }
  return found;
}
const fields = v => v && typeof v === 'object' && !Array.isArray(v) ? Object.keys(v) : [], NAMED = { field: k => `without "${k}"`, text: k => `"${k}" is text`, blank: k => `"${k}" is empty` };
// Every field of a record: once missing, and numbers also as text and empty.
function inside(i, o, put, add) {
  for (const k of fields(o).slice(0, 6)) { const { [k]: v, ...rest } = o, at = `${i}.${k}`; add(at, 'field', { ...put(rest), field: k }); if (typeof v === 'number') { add(at, 'text', { ...put({ ...o, [k]: 'abc' }), field: k }); add(at, 'blank', { ...put({ ...o, [k]: '' }), field: k }); } }
}
function table(name, text, add) {
  const lines = text.trim().split(/\r?\n/), csv = /\.(csv|tsv)$/i.test(name); if (!text.trim()) return; add('nothing', ''); if (!csv) return;
  if (lines.length > 1) add('head', lines[0] + '\n');
  if (text.includes(',') && !/[;"]/.test(text)) add('semicolon', text.replaceAll(',', ';'));
  const rest = lines.slice(1).join('\n'), at = rest.search(/[A-Za-z]{2,}/); if (at >= 0) { const word = /^[A-Za-z]+/.exec(rest.slice(at))[0]; add('accent', `${lines[0]}\n${rest.slice(0, at + word.length - 1)}é${rest.slice(at + word.length)}\n`, { latin: [name] }); }
}

// Messages that Python and JavaScript write themselves when code goes on with a wrong value.
const RAW = /not supported between instances|unsupported operand|can't multiply|bad operand type|object has no attribute|object is not (iterable|subscriptable|callable)|can only concatenate|must be real number|InvalidOperation|ConversionSyntax|decimal\.\w+|is not a function|Cannot (read propert|mix BigInt|convert|destructure)|is not iterable|is not defined|^KeyError: '?[\w-]+'?$|index out of range|^ZeroDivisionError: .*(division|modulo)|(empty|no) (sequence|iterable)|arg is an empty|of empty (array|iterable)|codec can't decode|^StopIteration|^RecursionError|Maximum call stack/;
const confusing = error => RAW.test(error) ? `stops with an error that people will not understand: ${cut(error, 120)}` : undefined;
// What is worth telling, or undefined.
export function strangeAnswer(got, p = {}) {
  if (got?.hung) return 'never finishes'; if (!got || got.odd && !got.ran) return undefined;
  if (p.kind === 'twice') return got.error !== undefined ? undefined : got.again ? `gives ${short(got.value ?? null)} the first time and ${got.again.error !== undefined ? `an error (${cut(got.again.error, 80)})` : short(got.again.value ?? null)} the second time` : got.changed && got.value !== null && got.value !== undefined ? 'also changes the data it was given, so whatever uses that data next gets something else' : undefined;
  if (got.error !== undefined) return confusing(got.error);
  if (got.nan) return 'gives "not a number" and no error';
  if (/\ufffd/.test(JSON.stringify(got.value ?? ''))) return 'turns letters into unreadable signs';
  if (p.kind === 'semicolon') return agree(p.expect ?? null, got.value) === 'no' ? `reads it wrongly and gives ${short(got.value)}` : undefined;
  if (RAW_ONLY.has(p.kind)) return undefined;
  if (got.ran) return 'gives no usable answer and no error';
  return got.value === null || got.value === false ? undefined : `accepts it and gives ${short(got.value)}`;
}
// One row for each input, however many things go wrong with it.
export function rowsOf(list, got, max = 6) {
  const rows = new Map();
  list.map((p, i) => ({ p, says: strangeAnswer(got[i], p) })).filter(x => x.says).sort((a, b) => ORDER.indexOf(a.p.kind) - ORDER.indexOf(b.p.kind)).forEach(({ p, says }) => {
    const row = rows.get(p.id); if (row) row.also.push(KINDS[p.kind]); else rows.set(p.id, { p, call: p.field ? `${p.name}, ${NAMED[p.kind](p.field)}` : callText(p) + (p.files && !/^(text|blank|zero|nan)$/.test(p.kind) && p.kind !== 'twice' ? ` (${KINDS[p.kind]})`: ''), says, also: [] });
  });
  // The same trouble with several inputs of one function is one row: "price or percent = "abc"".
  const all = []; for (const { p, call, says, also } of rows.values()) {
    const text = says + (also.length ? `. Trouble also with: ${also.join(', ')}` : ''), input = !p.field && VALUE[p.kind] && namesIn(p.inputs)[Number(p.id.split(' ').at(-1))], twin = input && all.find(r => r.at === `${p.file} ${p.name} ${p.kind}` && r.says === text);
    if (twin) twin.names.push(input); else all.push({ call, says: text, ...(input ? { at: `${p.file} ${p.name} ${p.kind}`, names: [input], p } : {}) });
  }
  return { rows: all.slice(0, max).map(({ call, says, names, p }) => ({ call: names?.length > 1 ? `${p.name} with ${names.slice(0, -1).join(', ')} or ${names.at(-1)} = ${VALUE[p.kind]}` : call, says })), more: Math.max(0, all.length - max) };
}

// Programs that people start themselves. One that waits for answers, opens a window or runs as a server cannot be tried this way.
const WAITS = /\binput\s*\(|tkinter|pygame|PyQt|http\.server|flask|fastapi|uvicorn|django|createServer|\.listen\s*\(|express|readline|process\.stdin|sys\.stdin|while\s+True|while\s*\(\s*true|setInterval|electron/i;
const starts = (f, code) => languageOf(f) === 'py' ? /__main__/.test(code) : languageOf(f) === 'js' && /process\.argv/.test(code);
const SAFE = /^\w[\w./-]*$/;
export async function tryPrograms({ root, sources, run, temp }) {
  const rows = []; let copy;
  try {
    const { texts, bad, keep } = await look(root), list = sources.filter(f => texts.has(f) && !bad.has(f) && SAFE.test(f) && starts(f, texts.get(f)) && !WAITS.test(texts.get(f))).slice(0, 2); if (!list.length) return { rows, tried: [] };
    copy = await makeCopy(root, keep, 'examples', temp);
    for (const f of list) for (const more of ['', ' abc']) {
      const command = `${languageOf(f) === 'py' ? 'python' : 'node'} ${f}${more}`, r = await run({ id: 'examples', label: 'Program', command }, copy, 10e3), py = r.output.lastIndexOf('Traceback (most recent call last)');
      const error = py >= 0 ? r.output.slice(py).split('\n').filter(l => /^\S/.test(l)).slice(1)[0] : /^\s+at .+:\d+:\d+\)?$/m.test(r.output) ? r.output.split('\n').find(l => /^\w*(Error|Exception)\b/.test(l)) ?? 'an error with a list of code lines' : undefined;
      if (r.status === 'timeout') rows.push({ call: command, says: 'does not finish within 10 seconds' }); else if (error) { rows.push({ call: command, says: `stops with a list of code lines instead of a clear message: ${cut(error, 120)}` }); break; }
    }
    return { rows, tried: list };
  } catch { return { rows, tried: [] }; } finally { if (copy) await dropCopy(copy); }
}
async function look(root) { const keep = await listFiles(root) ?? [], texts = new Map(); for (const f of keep) if (languageOf(f)) texts.set(f, await readFile(join(root, f), 'utf8').catch(() => '')); return { keep, texts, bad: harmful(texts) }; }

// What nobody tried. A card that is silent about this looks better than it is.
export async function gapsOf({ root, sources, items = [], programs = [] }) {
  const { texts, bad } = await look(root), gaps = [], add = (what, why) => gaps.push({ what, why });
  for (const f of sources) {
    if (!texts.has(f) || isTest(f)) continue; const lang = languageOf(f), text = texts.get(f);
    if (!['py', 'js', 'ts'].includes(lang)) { add(f, 'The second opinion cannot call code in this language'); continue; }
    if (bad.has(f)) { add(f, 'It can delete files, start programs, or use the internet or a database, so TideCheck does not call it'); continue; }
    const code = mask(text, lang);
    for (const m of code.matchAll(lang === 'py' ? /^class (\w+)([^\n]*):[^\n]*\n((?:[ \t]+[^\n]*\n|\s*\n)*)/gm : /^(?:export\s+(?:default\s+)?)?class (\w+)([^{\n]*)\{([\s\S]*?)^\}/gm)) if (!/Error|Exception/.test(m[1] + m[2]) && (lang === 'py' ? /^[ \t]+(?:async )?def [A-Za-z]/m : /^[ \t]+(?!constructor\b|if\b|for\b|while\b|switch\b|catch\b|return\b)(?:static |async |get |set )*[A-Za-z]\w*\s*\([^)]*\)[^;{\n]*\{/m).test(m[3])) add(m[1], 'A class. The second opinion calls only functions');
    for (const g of functionsIn(f, text)) if (!items.some(e => e.file === f && e.name === g.name)) add(g.name, 'No example could be compared');
    if (starts(f, text) && !programs.includes(f) && /argv|argparse|\binput\s*\(|click|typer/.test(text)) add(f, WAITS.test(text) ? 'As a program it waits for input, opens a window or keeps running, so TideCheck did not start it' : 'TideCheck did not start it as a program');
  }
  return gaps.slice(0, 12);
}
