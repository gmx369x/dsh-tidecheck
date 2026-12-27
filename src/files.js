// Small files for the second opinion, so that functions that read or write files can be tried too.
// Everything happens in a folder of its own inside the copy. Names never have folders, so nothing else on the PC is touched.
const WORDS = new Set(['path', 'file', 'filename', 'filepath', 'csv', 'tsv', 'json', 'xml', 'txt']), NAME = /^[\p{L}\p{N}_][\p{L}\p{N}_ .-]{0,40}$/u, plain = v => !!v && typeof v === 'object' && !Array.isArray(v);
const numeric = v => typeof v === 'number' ? v : typeof v === 'string' && /^-?\d+(\.\d+)?$/.test(v.trim()) ? Number(v) : NaN;
const strings = v => typeof v === 'string' ? [v] : v && typeof v === 'object' ? Object.values(v).flatMap(strings) : [];

// Whether an input is probably the path of a file, by its name: csv_path, inputFile, but not profile.
export const takesFile = inputs => [...inputs.matchAll(/(?:^|[,{(]|\.\.\.)\s*([A-Za-z_$][\w$]*)/g)].some(m => m[1].replace(/([a-z\d])([A-Z])/g, '$1_$2').toLowerCase().split('_').some(w => WORDS.has(w)));
// What a function says about itself: only there, or in the user's words, stands how its file must look. `end` is where its inputs end, `start` where it begins.
export function aboutOf(text, lang, start, end) {
  let t; if (lang === 'py') t = /^\s*(?:->[^\n]*?)?:\s*[rRuU]?("""|''')([\s\S]*?)\1/.exec(text.slice(end + 1, end + 3000))?.[2];
  else { const at = text.lastIndexOf('/**', start), to = text.indexOf('*/', at); if (at >= 0 && to >= 0 && to < start && !text.slice(to + 2, start).trim()) t = text.slice(at + 3, to).replace(/^\s*\*/gm, ''); }
  t = t?.replace(/\s+/g, ' ').trim(); return t ? t.slice(0, 600) : undefined;
}

export const FILES = [
  'Some functions take the path of a file. For these, add small files to the example: "files":{"in.csv":"name,age\\nAnna,30\\n"}, and use the name of the file in "args". A file that the function writes goes into "args" too, and the numbers that must be in it go into "holds":{"out.csv":[56,5.6]}. Names have no folders. "fine" can use another one of the files.',
  'How a file must look follows from the request or from what the function says about itself. If neither tells you, leave the function out. Use its description only for the form of the file. The right answer always comes from the user\'s words. Give at least one example with a normal file, and one with something real files have, such as an empty value or text where a number belongs.',
].join('\n');

// Clean files from an example, {} if it has none, or undefined if something is wrong with them.
export function readFiles(e, inputs) {
  const used = strings([e.args, e.fine]), risky = takesFile(inputs) ? /^[A-Za-z]:|^[\\/~]|\.\.([\\/]|$)/ : /^[A-Za-z]:[\\/]|^~[\\/]|^\\\\|\.\.[\\/]/; if (used.some(s => risky.test(s))) return undefined;
  const files = plain(e.files) ? Object.entries(e.files) : [], holds = plain(e.holds) ? Object.entries(e.holds).map(([n, v]) => [n, (Array.isArray(v) ? v : [v]).map(numeric)]) : [];
  if (files.length > 3 || holds.length > 2 || [...files, ...holds].some(([n]) => !NAME.test(n) || !used.includes(n)) || files.some(([, t]) => typeof t !== 'string' || t.length > 1500) || holds.some(([n, v]) => !v.length || v.length > 8 || v.some(x => !Number.isFinite(x)) || files.some(([f]) => f === n))) return undefined;
  return { ...(files.length ? { files: Object.fromEntries(files) } : {}), ...(holds.length ? { holds: Object.fromEntries(holds) } : {}) };
}
export const numbersIn = text => (text.match(/-?\d+(\.\d+)?/g) ?? []).map(Number);
// The first file that does not hold its numbers.
export const lacking = (e, got) => Object.entries(e.holds ?? {}).find(([n, want]) => { const have = typeof got?.files?.[n] === 'string' ? numbersIn(got.files[n]) : []; return want.some(w => !have.some(h => Math.abs(h - w) <= 1e-9 * Math.max(1, Math.abs(w)))); })?.[0];

// The same file as people really have it. The answer must stay the same, so no AI is needed. One example for each code file is enough.
// Only tables and texts: hardly any program reads JSON with the mark, and in a plain text an empty line can really change the answer.
export function twins(items) {
  const found = [], seen = new Set();
  for (const e of items) {
    if (e.verdict !== 'yes' || e.error || e.twin || seen.has(e.file) || !e.files) continue; const name = e.args.find(a => typeof a === 'string' && Object.hasOwn(e.files, a)), text = e.files[name]; if (!text?.trim()) continue; seen.add(e.file);
    const { rules: _r, half: _h, got: _g, fine: _f, ...base } = e, add = (twin, t, why) => found.push({ ...base, files: { ...e.files, [name]: t }, twin, why });
    if (/\.(csv|tsv|txt)$/i.test(name) && !text.startsWith('\ufeff')) add('mark', '\ufeff' + text, /\.csv$/i.test(name) ? 'Excel puts a hidden mark at the start of a file when you save it as "CSV UTF-8". You cannot see it. Without the mark, the code reads the same file correctly.' : 'Some programs put a hidden mark at the start of a text file. You cannot see it. Without the mark, the code reads the same file correctly.');
    if (/\.(csv|tsv)$/i.test(name) && !/\n\s*\n\s*$/.test(text)) add('line', text.replace(/\s*$/, '') + '\n\n', 'An empty line at the end of a file happens easily. Without it, the code reads the same file correctly.');
    if (/\.(csv|tsv|txt)$/i.test(name) && !text.includes('\r')) add('windows', text.replaceAll('\n', '\r\n'), 'Excel and many Windows programs end each line with two hidden signs instead of one. With only one, the code reads the same file correctly.');
  }
  return found;
}
const TWIN = { mark: name => /\.csv$/i.test(name) ? 'saved by Excel as "CSV UTF-8" (a hidden mark, U+FEFF, at the start)' : 'saved with a hidden mark (U+FEFF) at the start', line: () => 'with an empty line at the end', windows: () => 'with Windows line ends (\\r\\n)' };
// The question to the user is about such files in general. The example comes below it.
export const twinAsks = e => `Should ${e.name} also read ${e.twin === 'line' ? 'files with an empty line at the end' : e.twin === 'windows' ? 'files with Windows line ends' : /\.csv$/i.test(e.args.find(a => Object.hasOwn(e.files, a)) ?? '') ? 'files that Excel saves as "CSV UTF-8"' : 'files with a hidden mark at the start'}?`;
export function filesText(e) {
  const list = Object.entries(e.files ?? {}); if (!list.length) return '';
  const show = t => { const s = t.replace(/^\ufeff/, '').trim().replace(/\s*\n\s*/g, ' ⏎ '); return s ? `"${s.length > 120 ? s.slice(0, 119) + '…' : s}"` : 'empty'; };
  return `, where ${list.map(([n, t]) => `${n} is ${show(t)}`).join(' and ')}${e.twin ? `, ${TWIN[e.twin](e.args.find(a => Object.hasOwn(e.files, a)) ?? '')}` : ''}`;
}
