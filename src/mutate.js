// The mistake test: puts small mistakes into a copy of the code, one at a time, and finds out which ones the tests notice.
import { readFile, utimes, writeFile } from 'node:fs/promises';
import { join, posix } from 'node:path';
import { isTest } from './watch.js';
import { listFiles, makeCopy, dropCopy } from './copy.js';

const LANGUAGE = { py: 'py', js: 'js', mjs: 'js', cjs: 'js', ts: 'ts', mts: 'ts', cts: 'ts', go: 'go', rs: 'rs' };
export const languageOf = file => /\.d\.[mc]?ts$/i.test(file) ? undefined : LANGUAGE[file.split('.').at(-1).toLowerCase()];
const TEXT = '\u0001'; // stands for text inside quotes

// The same code, same length, with comments and quoted text blanked, so that only real code is changed.
export function mask(text, lang, keepText = false) {
  const out = text.split(''), n = text.length; let i = 0;
  const blank = (to, c) => { for (; i < to; i++) if (out[i] !== '\n' && c !== undefined) out[i] = c; };
  const quoted = (from, end, { line = false, raw = false } = {}) => {
    for (let k = from; k < n; k++) { if (!raw && text[k] === '\\') { k++; continue; } if (text.startsWith(end, k)) return k + end.length; if (line && text[k] === '\n') return k; }
    return n;
  };
  const template = from => { // `text ${code} text`
    for (let k = from; k < n; k++) {
      if (text[k] === '\\') { k++; continue; } if (text[k] === '`') return k + 1;
      if (text.startsWith('${', k)) { let depth = 1; for (k += 2; k < n && depth; k++) { const c = text[k]; if (c === '{') depth++; else if (c === '}') depth--; else if (c === '`') k = template(k + 1) - 1; else if (c === '"' || c === "'") k = quoted(k + 1, c, { line: true }) - 1; } k--; }
    }
    return n;
  };
  const word = keepText ? undefined : TEXT, js = lang === 'js' || lang === 'ts';
  while (i < n) {
    const c = text[i];
    if (lang === 'py') {
      if (c === '#') { blank(quoted(i, '\n', { line: true, raw: true }) , ' '); continue; }
      if (c === '"' || c === "'") { const three = c.repeat(3); blank(text.startsWith(three, i) ? quoted(i + 3, three) : quoted(i + 1, c, { line: true }), word); continue; }
    } else {
      if (c === '/' && text[i + 1] === '/') { const e = text.indexOf('\n', i); blank(e < 0 ? n : e, ' '); continue; }
      if (c === '/' && text[i + 1] === '*') {
        let k = i + 2, depth = 1; while (k < n && depth) { if (text.startsWith('*/', k)) { depth--; k += 2; } else if (lang === 'rs' && text.startsWith('/*', k)) { depth++; k += 2; } else k++; }
        blank(k, ' '); continue;
      }
      if (c === '`' && lang !== 'rs') { blank(js ? template(i + 1) : quoted(i + 1, '`', { raw: true }), word); continue; }
      if (lang === 'rs') {
        const raw = /^b?r(#*)"/.exec(text.slice(i, i + 12)); if (raw && !/\w/.test(text[i - 1] ?? '')) { blank(quoted(i + raw[0].length, '"' + raw[1], { raw: true }), word); continue; }
        if (c === "'") { const one = /^'(\\[^']+|[^\\'])'/u.exec(text.slice(i, i + 14)); if (one) { blank(i + one[0].length, word); continue; } i++; continue; } // else a lifetime
      } else if (c === "'") { blank(quoted(i + 1, "'", { line: true }), word); continue; }
      if (c === '"') { blank(quoted(i + 1, '"', { line: lang !== 'rs' }), word); continue; }
      if (js && c === '/') { // a search pattern, or a division
        const before = text.slice(Math.max(0, i - 40), i).trimEnd();
        if (!before || /[(,=:[!&|?{};+~>]$/.test(before) || /\b(return|typeof|case|in|of)$/.test(before)) { let k = i + 1, set = false; for (; k < n && text[k] !== '\n'; k++) { if (text[k] === '\\') k++; else if (text[k] === '[') set = true; else if (text[k] === ']') set = false; else if (text[k] === '/' && !set) break; } if (text[k] === '/') { blank(k + 1, word); continue; } }
      }
    }
    i++;
  }
  return out.join('');
}

const FLIP = { '<': '<=', '<=': '<', '>': '>=', '>=': '>', '==': '!=', '!=': '==', '===': '!==', '!==': '===', '+': '-', '-': '+', '*': '/', '/': '*', '%': '*', '//': '*', '&&': '||', '||': '&&', and: 'or', or: 'and', true: 'false', false: 'true', True: 'False', False: 'True' };
const WAY = { HALF_UP: 'HALF_EVEN', HALF_EVEN: 'HALF_UP', HALF_DOWN: 'HALF_UP', UP: 'DOWN', DOWN: 'UP', CEILING: 'FLOOR', FLOOR: 'CEILING', round: 'floor', floor: 'ceil', ceil: 'floor', trunc: 'ceil', Round: 'Floor', RoundToEven: 'Round', Floor: 'Ceil', Ceil: 'Floor', Trunc: 'Ceil' };
const IMPORT = { py: /^\s*(import|from)\b/, js: /^\s*(import\b|export\b.*\bfrom\b|.*\brequire\()/, ts: /^\s*(import\b|export\b.*\bfrom\b|type\b|interface\b)/, go: /^\s*(import|package)\b/, rs: /^\s*(use|mod|extern)\b/ };
const WORDS = /(^|[^\w$])(return|in|and|or|not|if|elif|else|yield|print|case|function|await|import|export|from|as|typeof|void|mut|match)$/;

// Every small mistake that can be made in one file.
export function mistakes(file, text) {
  const lang = languageOf(file); if (!lang) return [];
  let code = mask(text, lang); const found = [], py = lang === 'py';
  if (lang === 'rs') { const tests = code.search(/#\[cfg\(test\)\]/); if (tests >= 0) code = code.slice(0, tests); }
  const starts = [0]; for (let i = 0; i < code.length; i++) if (code[i] === '\n') starts.push(i + 1);
  const lineAt = at => { let a = 0, b = starts.length - 1; while (a < b) { const m = (a + b + 1) >> 1; if (starts[m] <= at) a = m; else b = m - 1; } return a; };
  const lineText = (all, n) => all.slice(starts[n], (starts[n + 1] ?? all.length + 1) - 1);
  const add = (at, length, to, kind) => {
    const n = lineAt(at); if (IMPORT[lang].test(lineText(code, n))) return;
    const before = lineText(text, n).replace(/\r$/, ''), offset = at - starts[n], inLine = offset + length <= before.length;
    found.push({ file, at, length, to, kind, line: n + 1, before: before.trim().slice(0, 160), after: (inLine ? before.slice(0, offset) + to + before.slice(offset + length) : before.slice(0, offset) + to.split('\n')[0]).trim().slice(0, 160) });
  };
  // A sign between two values, not one in front of a value.
  const between = (at, length) => { const left = code.slice(Math.max(0, at - 60), at).trimEnd(), right = code.slice(at + length).trimStart()[0]; return /[\w)\]]$/.test(left) && !WORDS.test(left) && !!right && /[\w([!$-]/.test(right) && !/\d[eE]$/.test(left); };
  for (const m of code.matchAll(/(?<![<>=!\-+*/%&|^~:?])(===|!==|<=|>=|==|!=|<|>)(?![<>=-])/g)) {
    const open = /^[<>]$/.test(m[1]), apart = /\s/.test(code[m.index - 1] ?? '') && /\s/.test(code[m.index + m[1].length] ?? '');
    // Without spaces it may be a type, such as List<int>.
    if (open && (lang === 'ts' || lang === 'go' || lang === 'rs') && !apart) continue;
    add(m.index, m[1].length, FLIP[m[1]], 'comparison');
  }
  for (const m of code.matchAll(py ? /(?<![*/+\-%=<>!&|^@])(\/\/|[+\-*/%])(?![*/=>+-])/g : /(?<=\s)([+\-*/%])(?=\s)/g)) {
    const right = code.slice(m.index + m[1].length).trimStart();
    if (!between(m.index, m[1].length) || right[0] === TEXT || py && /^[a-z]{1,2}\u0001/i.test(right)) continue;
    add(m.index, m[1].length, FLIP[m[1]], 'maths');
  }
  for (const m of code.matchAll(py ? /\b(and|or)\b/g : /(?<=\s)(&&|\|\|)(?=\s)/g)) if (py || between(m.index, 2)) add(m.index, m[1].length, FLIP[m[1]], 'and/or');
  for (const m of code.matchAll(py ? /\b(True|False)\b/g : /(?<![\w$.])(true|false)(?![\w$:])/g)) add(m.index, m[1].length, FLIP[m[1]], 'yes/no');
  for (const m of code.matchAll(/(?<![\w.$])(\d+)(\.\d+)?(?![\w.])/g)) { if (m[1].length > 12) continue; add(m.index, m[0].length, `${Number(m[1]) + 1}${m[2] ?? ''}`, 'number'); }
  // Rounding the wrong way. In Python the names of the ways are also their values, so a text always works.
  if (py) for (const m of code.matchAll(/(?<![\w.])(?:decimal\.)?ROUND_(HALF_UP|HALF_EVEN|HALF_DOWN|UP|DOWN|CEILING|FLOOR)\b/g)) add(m.index, m[0].length, `'ROUND_${WAY[m[1]]}'`, 'rounding');
  for (const m of code.matchAll({ py: /(?<=\bmath\.)(floor|ceil)\b/g, go: /(?<=\bmath\.)(Round|RoundToEven|Floor|Ceil|Trunc)\b/g, rs: /(?<=\.)(round|floor|ceil|trunc)(?=\(\))/g }[lang] ?? /(?<=\bMath\.)(round|floor|ceil|trunc)\b/g)) add(m.index, m[1].length, WAY[m[1]], 'rounding');
  // A condition that is never true.
  const off = py ? 'False and ' : 'false && ';
  for (const m of code.matchAll(py ? /^[ \t]*(?:if|elif)\b/gm : lang === 'js' || lang === 'ts' ? /(?<![\w$.])if\s*\(/g : /(?<![\w.])if\s/g)) {
    let from = m.index + m[0].length, k = from, depth = 0; const end = py ? ':' : lang === 'js' || lang === 'ts' ? ')' : '{';
    for (; k < code.length; k++) { const c = code[k]; if (depth === 0 && c === end) break; if ('([{'.includes(c)) depth++; else if (')]}'.includes(c)) depth--; if (depth < 0) break; }
    if (code[k] !== end || k - from > 600) continue;
    const semi = lang === 'go' ? code.slice(from, k).lastIndexOf(';') : -1; if (semi >= 0) from += semi + 1;
    const inner = code.slice(from, k); if (!inner.trim() || lang === 'rs' && /\blet\b/.test(inner) || py && /\blambda\b/.test(inner)) continue;
    from += inner.length - inner.trimStart().length; const to = from + inner.trim().length;
    add(from, to - from, `${off}(${text.slice(from, to)})`, 'condition');
  }
  return found.sort((a, b) => a.at - b.at || a.length - b.length);
}

// At most `max` mistakes, spread over all lines, in an order that is still fair when the time runs out.
export function pick(all, max) {
  const seen = new Map(), tiers = [];
  for (const m of all) { const key = `${m.file}:${m.line}`, r = seen.get(key) ?? 0; seen.set(key, r + 1); (tiers[r] ??= []).push(m); }
  const mix = list => list.map((m, i) => [((i + 1) * 0.6180339887) % 1, m]).sort((a, b) => a[0] - b[0]).map(x => x[1]);
  return tiers.flatMap(mix).slice(0, max);
}

// Wrong code must not be able to do harm. Files that can delete, start programs, reach the internet, a database or the user's own folders are never changed.
const HARM = /\b(rmtree|rmdir|removedirs|unlink(Sync)?|rmSync|RemoveAll|remove_dir\w*|remove_file|subprocess|child_process|execSync|spawnSync|popen|requests|urllib\w*|httpx|aiohttp|websockets?|socket|smtplib|ftplib|paramiko|axios|fetch|XMLHttpRequest|reqwest|sqlite3?|psycopg\w*|pymysql|mysql\w*|mongodb|pymongo|sqlalchemy|homedir|expanduser|home_dir|UserHomeDir|winreg|ctypes|pyautogui|boto3)\b|\bos\.(remove|rename|replace|system|kill|exec\w*|spawn\w*|Remove|Rename|startfile)\b|\bshutil\.move\b|\bfs(p|Promises)?\.(rm|rename)\b|\bexec\.Command\b|\bprocess::Command\b|\bPath\.home\b|\bnet\/http\b|\bnode:(http|https|net|dgram)\b|\bAPPDATA\b|\.unlink\(/;
export function harmful(texts) { // Map(file -> text)
  const bad = new Set(), code = [...texts].filter(([f]) => languageOf(f) && !isTest(f)).map(([f, t]) => [f, mask(t, languageOf(f), true)]);
  for (const [f, t] of code) if (HARM.test(t)) bad.add(f);
  for (let more = bad.size > 0; more;) {
    more = false;
    for (const [f, t] of code) if (!bad.has(f) && [...bad].some(b => { const n = posix.basename(b).replace(/\.\w+$/, ''), names = /^(__init__|index|mod|main|lib)$/.test(n) ? [n, posix.basename(posix.dirname(b))] : [n]; return names.some(x => x !== '.' && new RegExp(`(^|[^\\w])${x.replace(/[^\w]/g, '\\$&')}([^\\w]|$)`).test(t)); })) { bad.add(f); more = true; }
  }
  return bad;
}

const BROKEN = /\b(SyntaxError|IndentationError|TabError)\b|\[build failed\]|could not compile|error TS\d+/;

// state: 'done', 'skipped' (it would not be safe) or 'unknown' (the tests do not run in a copy, or there is nothing to change).
export async function mistakeTest({ root, sources, checks, run, signal, temp, workers = 4, max = 60, budgetMs = 45e3, now = Date.now }) {
  const tests = checks.filter(c => /^test\b/.test(c.id)), copies = [], unknown = { state: 'unknown' };
  if (!tests.length) return unknown;
  try {
    const keep = await listFiles(root); if (!keep) return unknown;
    const texts = new Map(); for (const f of keep) if (languageOf(f)) texts.set(f, await readFile(join(root, f), 'utf8'));
    const mine = sources.filter(f => texts.has(f) && !isTest(f)), bad = harmful(texts), safe = mine.filter(f => !bad.has(f));
    if (mine.length && !safe.length) return { state: 'skipped' };
    const all = safe.flatMap(f => mistakes(f, texts.get(f))), list = pick(all, max); if (!list.length) return unknown;
    const first = await makeCopy(root, keep, 'mistakes', temp); copies.push(first);
    const once = async (at, limit) => { for (const k of tests) { const r = await run(k, join(at, k.folder), limit); if (r.status !== 'passed') return r; } return { status: 'passed', output: '' }; };
    let begun = now(); const stop = begun + budgetMs;
    if ((await once(first, budgetMs)).status !== 'passed') return unknown;
    // The second run shows how long the tests take when everything is warm.
    begun = now(); if ((await once(first, budgetMs)).status !== 'passed') return unknown;
    const usual = now() - begun, limit = Math.max(5000, usual * 5);
    while (copies.length < Math.min(workers, list.length)) copies.push(await makeCopy(root, keep, 'mistakes', temp));
    const missed = []; let next = 0, noticed = 0, clock = 0;
    // Each write gets a new time in the future, because Python and Rust otherwise reuse what they built before.
    const put = async (at, f, t) => { const path = join(at, f), when = new Date(Date.now() + 10e3 + ++clock * 2000); await writeFile(path, t); await utimes(path, when, when); };
    await Promise.all(copies.map(async at => {
      while (next < list.length && now() + usual < stop && !signal?.aborted) {
        const m = list[next++], t = texts.get(m.file);
        await put(at, m.file, t.slice(0, m.at) + m.to + t.slice(m.at + m.length));
        const r = await once(at, limit); await put(at, m.file, t);
        if (r.status === 'passed') missed.push(m); else if (r.status === 'timeout' || r.status === 'failed' && !BROKEN.test(r.output)) noticed++;
      }
    }));
    if (signal?.aborted || !(noticed + missed.length)) return unknown;
    missed.sort((a, b) => a.file < b.file ? -1 : a.file > b.file ? 1 : a.at - b.at);
    return { state: 'done', noticed, total: noticed + missed.length, possible: all.length, left: mine.length - safe.length, missed: missed.map(({ file, line, before, after }) => ({ file, line, before, after })), raw: missed };
  } catch { return unknown; }
  finally { await Promise.all(copies.map(dropCopy)); }
}
