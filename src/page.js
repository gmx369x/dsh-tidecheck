// Opens a plain web page in a hidden Microsoft Edge, as a visitor would, and plays the page tests.
import { createServer } from 'node:http';
import { readFile, readdir, realpath, mkdtemp, rm } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, posix, sep, extname } from 'node:path';
import { edge } from './screen.js';
import { signature } from './run.js';

const MAX_PAGES = 3, MAX_TESTS = 8, MAX_STEPS = 12, wait = ms => new Promise(r => setTimeout(r, ms));
const line = (v, max = 120) => typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '';

// ---- Which pages
const refs = text => [...text.matchAll(/<(?:script|link|img|source|iframe|audio|video)\b[^>]*?\b(?:src|href)\s*=\s*["']?([^"'\s>]+)/gi)].map(m => m[1].split(/[?#]/)[0]).filter(r => r && !/^([a-z][\w+.-]*:|\/\/)/i.test(r));
// Templates, parts of pages, and pages that a build tool must prepare first cannot be opened as they are.
export function isPlain(text) {
  const outside = text.replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, '');
  return /<(!doctype|html|body)\b/i.test(text) && !/\{\{|\{%|<%|<\?php|%PUBLIC_URL%/i.test(outside) && !refs(text).some(r => /\.(tsx?|jsx|vue|svelte)$/i.test(r) || /^\/src\//.test(r));
}
export const isLively = text => /<(button|input|select|textarea|canvas|form|dialog|details)\b|addEventListener|\bon(click|key\w+|pointer\w+|mouse\w+|input|change|submit)\s*=/i.test(text);

// Changed pages first, then pages that use a changed script or style.
export async function findPages(root, touched) {
  const found = [], seen = new Set(), read = f => readFile(join(root, f), 'utf8').catch(() => undefined);
  const add = async (file, uses) => {
    if (found.length >= MAX_PAGES || seen.has(file)) return; const text = await read(file); if (text === undefined || text.length > 5e6 || !isPlain(text)) return;
    const dir = posix.dirname(file), mine = refs(text).map(r => r.startsWith('/') ? r.slice(1) : posix.join(dir === '.' ? '' : dir, r));
    if (uses && !mine.includes(uses)) return;
    seen.add(file);
    let site = dir === '.' ? '' : dir;
    for (let up = Math.max(0, ...refs(text).map(r => posix.normalize(r).split('/').filter(p => p === '..').length)); up > 0 && site; up--) site = site.includes('/') ? posix.dirname(site) : '';
    found.push({ file, site, lively: isLively(text + (await Promise.all(mine.filter(f => /\.m?js$/i.test(f)).slice(0, 8).map(read))).join('\n')) });
  };
  for (const f of touched.filter(f => /\.html?$/i.test(f)).sort((a, b) => /(^|\/)index\./i.test(b) - /(^|\/)index\./i.test(a))) await add(f);
  for (const f of touched.filter(f => /\.(m?js|css)$/i.test(f)).slice(0, 20)) {
    let dir = posix.dirname(f);
    for (let i = 0; i < 4; i++) {
      for (const n of (await readdir(join(root, dir)).catch(() => [])).filter(n => /\.html?$/i.test(n)).slice(0, 10)) await add(dir === '.' ? n : `${dir}/${n}`, f);
      if (dir === '.') break; dir = posix.dirname(dir);
    }
  }
  return found;
}

// ---- Page tests: plain data, never code
const DO = ['click', 'double-click', 'hold', 'release', 'drag', 'move', 'key', 'type', 'set', 'wait', 'check'], IS = ['equals', 'contains', 'more', 'less', 'changed', 'same'];
const spot = v => Array.isArray(v) && v.length === 2 && v.every(n => Number.isFinite(n) && n >= 0 && n <= 1) ? v : undefined;
const drop = o => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));
// Returns the tests that can be used, and what is wrong with the others.
export function cleanTests(list) {
  const tests = [], wrong = [];
  for (const t of (Array.isArray(list) ? list : []).slice(0, 20)) {
    const name = line(t?.name); let bad = !name && 'a test has no name';
    const steps = (Array.isArray(t?.steps) ? t.steps : []).slice(0, MAX_STEPS).map(s => {
      const step = drop({ do: s?.do, on: line(s?.on, 200) || undefined, at: spot(s?.at), to: spot(s?.to), button: s?.button === 'right' ? 'right' : undefined, speed: ['quick', 'slow'].includes(s?.speed) ? s.speed : undefined,
        key: typeof s?.key === 'string' ? s.key.slice(0, 30) : undefined, text: ['string', 'number'].includes(typeof s?.text) ? String(s.text).slice(0, 300) : undefined,
        ms: Number.isFinite(s?.ms) ? Math.min(3000, Math.max(0, s.ms)) : undefined, read: line(s?.read, 60) || undefined, is: s?.is, value: ['string', 'number', 'boolean'].includes(typeof s?.value) ? String(s.value).slice(0, 300) : undefined });
      if (!DO.includes(step.do)) bad ||= `it has an unknown step "${line(String(s?.do), 30)}"`;
      else if (step.do === 'check') { if (!step.on || !IS.includes(step.is)) bad ||= 'a check needs "on" and "is"'; else if (['equals', 'contains'].includes(step.is) && step.value === undefined) bad ||= `a check with "${step.is}" needs a "value"`; }
      else if (step.do === 'drag' && !step.to) bad ||= 'a drag needs "to"'; else if (step.do === 'key' && !step.key) bad ||= 'a key step needs "key"'; else if (['type', 'set'].includes(step.do) && (!step.on || step.text === undefined)) bad ||= `a ${step.do} step needs "on" and "text"`;
      return step;
    });
    if (!steps.some(s => s.do === 'check')) bad ||= 'it checks nothing'; if (!steps.some(s => !['check', 'wait'].includes(s.do))) bad ||= 'it does nothing on the page';
    if (bad) wrong.push(`${name || 'Test'}: ${bad}`); else if (tests.length < MAX_TESTS && !tests.some(x => x.name === name)) tests.push({ name, steps });
  }
  return { tests, wrong };
}
const seconds = ms => `${Number((ms / 1000).toFixed(1))} s`;
const WHAT = { text: '', value: 'the value of ', visible: 'whether you can see ', count: 'the number of ' };
const thing = s => (WHAT[s.read ?? 'text'] ?? `${s.read} of `) + s.on;
const wanted = s => s.read === 'visible' && s.is === 'equals' ? `${s.on} ${s.value === 'true' ? 'can be seen' : 'cannot be seen'}` : `${thing(s)} ${{ equals: `is "${s.value}"`, contains: `contains "${s.value}"`, more: 'goes up', less: 'goes down', changed: 'changes', same: 'stays the same' }[s.is]}`;
const act = s => { const on = s.on ? ` on ${s.on}` : '', right = s.button ? 'right ' : ''; return { click: `${right}click${on}`, 'double-click': `double-click${on}`, hold: `hold the ${right || 'left '}button still${on} for ${seconds(s.ms ?? 800)}`, release: 'let go', drag: `${right}drag${on}${s.speed ? ` (only ${s.speed})` : ', quick and slow'}`, move: `move the mouse${on}`, key: `press ${s.key === ' ' ? 'Space' : s.key}`, type: `type "${s.text}"${on}`, set: `set ${s.on} to ${s.text}`, wait: `wait ${seconds(s.ms ?? 500)}` }[s.do]; };
// What a test does, in words for the user.
export const describe = t => { const text = t.steps.filter(s => s.do !== 'wait').map(s => s.do === 'check' ? `see that ${wanted(s)}` : act(s)).join(', then '); return text[0].toUpperCase() + text.slice(1); };

// ---- A server for this page only, on this PC only
const TYPES = { html: 'text/html', htm: 'text/html', js: 'text/javascript', mjs: 'text/javascript', css: 'text/css', json: 'application/json', svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', avif: 'image/avif', ico: 'image/x-icon', wasm: 'application/wasm', woff2: 'font/woff2', woff: 'font/woff', ttf: 'font/ttf', mp3: 'audio/mpeg', mp4: 'video/mp4', webm: 'video/webm', txt: 'text/plain', csv: 'text/csv', xml: 'application/xml' };
export async function serve(folder) {
  const home = await realpath(folder); let host;
  const server = createServer(async (req, res) => {
    const no = code => { res.writeHead(code, { 'cache-control': 'no-store' }); res.end(); };
    try {
      // Another web page must not reach this server under a name of its own.
      if (req.headers.host !== host || !['GET', 'HEAD'].includes(req.method)) return no(403);
      const path = decodeURIComponent(new URL(req.url, `http://${host}`).pathname);
      if (path.includes('\\') || path.includes('\0') || path.split('/').some(p => p.startsWith('.'))) return no(404);
      const real = await realpath(join(home, path.endsWith('/') ? path + 'index.html' : path)); if (!real.startsWith(home.endsWith(sep) ? home : home + sep)) return no(404);
      const body = await readFile(real), type = TYPES[extname(real).slice(1).toLowerCase()] ?? 'application/octet-stream';
      res.writeHead(200, { 'content-type': /^text|json|xml/.test(type) ? `${type}; charset=utf-8` : type, 'cache-control': 'no-store', 'cross-origin-resource-policy': 'same-origin' }); res.end(req.method === 'HEAD' ? undefined : body);
    } catch { no(404); }
  });
  await new Promise((ok, no) => { server.once('error', no); server.listen(0, '127.0.0.1', ok); });
  host = `127.0.0.1:${server.address().port}`;
  return { origin: `http://${host}`, close: () => { server.closeAllConnections?.(); server.close(); } };
}

// ---- The browser
const KEYS = { ' ': ['Space', 32], Space: ['Space', 32, ' '], Enter: ['Enter', 13], Escape: ['Escape', 27], Tab: ['Tab', 9], Backspace: ['Backspace', 8], Delete: ['Delete', 46], ArrowLeft: ['ArrowLeft', 37], ArrowUp: ['ArrowUp', 38], ArrowRight: ['ArrowRight', 39], ArrowDown: ['ArrowDown', 40], Home: ['Home', 36], End: ['End', 35], PageUp: ['PageUp', 33], PageDown: ['PageDown', 34] };
const MODS = { alt: 1, control: 2, ctrl: 2, meta: 4, shift: 8 };
function keyOf(text) {
  const parts = text.length > 1 ? text.split('+').filter(Boolean) : [text], name = parts.pop() ?? '+', modifiers = parts.reduce((n, p) => n | (MODS[p.toLowerCase()] ?? 0), 0);
  const [code, windowsVirtualKeyCode, real] = KEYS[name] ?? (/^[a-z]$/i.test(name) ? ['Key' + name.toUpperCase(), name.toUpperCase().charCodeAt(0)] : /^\d$/.test(name) ? ['Digit' + name, name.charCodeAt(0)] : ['', 0]), key = real ?? name;
  return { key, code, windowsVirtualKeyCode, modifiers, ...(modifiers & 7 ? {} : key.length === 1 ? { text: key } : key === 'Enter' ? { text: '\r' } : {}) };
}
async function openEdge({ subprocess, program, signal, temp }) {
  const dir = await mkdtemp(join(temp, 'tidecheck-page-')), ending = new AbortController(); let ws, done;
  const close = async () => {
    try { ws?.send(JSON.stringify({ id: 0, method: 'Browser.close' })); } catch {}
    if (done) await Promise.race([done, wait(2500)]); ending.abort(); try { ws?.close(); } catch {}
    if (done) await Promise.race([done, wait(3000)]);
    await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 }).catch(() => {});
  };
  try {
    const collect = { maxBytes: 20e3 };
    const handle = await subprocess.spawn({ argv: [program, '--headless=new', '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--disable-sync', '--disable-background-networking', '--disable-component-update', '--mute-audio', '--block-new-web-contents', '--window-size=1280,800', '--remote-debugging-port=0', `--user-data-dir=${dir}`, 'about:blank'], cwd: dir, stdio: { stdin: 'ignore', stdout: collect, stderr: collect }, graceMs: 1000, signal: AbortSignal.any([signal, ending.signal]), env: {} });
    done = Promise.resolve(handle.done).catch(() => {});
    let port; for (let i = 0; i < 100 && !port; i++) { signal.throwIfAborted(); await wait(150); try { port = readFileSync(join(dir, 'DevToolsActivePort'), 'utf8').split('\n')[0]; } catch {} }
    if (!port) throw new Error('Microsoft Edge did not start');
    const target = (await (await fetch(`http://127.0.0.1:${port}/json`, { signal })).json()).find(t => t.type === 'page');
    ws = new WebSocket(target.webSocketDebuggerUrl); await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = () => no(new Error('Microsoft Edge did not answer')); });
    const open = new Map(), heard = []; let n = 0;
    const send = (method, params = {}) => new Promise((ok, no) => {
      const id = ++n, end = f => v => { clearTimeout(t); open.delete(id); signal.removeEventListener('abort', stopped); f(v); }, stopped = () => end(no)(new Error('stopped'));
      const t = setTimeout(() => end(no)(new Error('The page did not react for 10 seconds')), 10e3); signal.addEventListener('abort', stopped, { once: true }); open.set(id, end(ok)); ws.send(JSON.stringify({ id, method, params }));
    });
    ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id) open.get(m.id)?.(m.result ?? { failed: m.error?.message }); else for (const f of heard) f(m.method, m.params); };
    const call = async (f, ...args) => { const r = await send('Runtime.evaluate', { awaitPromise: true, returnByValue: true, expression: `(${f})(...${JSON.stringify(args)})` }); if (r.exceptionDetails) throw new Error(line(r.exceptionDetails.exception?.description?.split('\n')[0] ?? r.exceptionDetails.text, 200)); return r.result?.value; };
    for (const m of ['Runtime.enable', 'Page.enable', 'Network.enable']) await send(m);
    await send('Browser.setDownloadBehavior', { behavior: 'deny' }); await send('Network.setCacheDisabled', { cacheDisabled: true });
    return { send, call, heard, close };
  } catch (error) { await close(); throw error; }
}

const READ = (on, what) => {
  const all = [...document.querySelectorAll(on)], e = all[0];
  if (what === 'count') return { value: String(all.length) };
  if (what === 'visible') return { value: String(!!e && e.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && e.getBoundingClientRect().width > 0) };
  if (!e) return { missing: true };
  if (what === 'value') return { value: String(e.type === 'checkbox' || e.type === 'radio' ? e.checked : e.value ?? '') };
  return { value: what && what !== 'text' ? e.getAttribute(what) : (e.innerText ?? e.textContent ?? '').replace(/\s+/g, ' ').trim() };
};
const PLACE = (on, at) => {
  const e = on ? document.querySelector(on) : document.documentElement; if (!e) return { missing: true };
  if (on) e.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
  const r = on ? e.getBoundingClientRect() : { left: 0, top: 0, width: innerWidth, height: innerHeight }; if (!r.width || !r.height) return { hidden: true };
  const x = Math.min(innerWidth - 1, Math.max(0, r.left + r.width * at[0])), y = Math.min(innerHeight - 1, Math.max(0, r.top + r.height * at[1])), top = on && document.elementFromPoint(x, y);
  const name = t => t.tagName.toLowerCase() + (t.id ? '#' + t.id : '');
  return { x, y, over: top && !e.contains(top) && !top.contains(e) && !(e.labels && [...e.labels].some(l => l.contains(top))) ? name(top) : undefined };
};
const SET = (on, text) => {
  const e = document.querySelector(on); if (!e) return { missing: true };
  if (e.type === 'checkbox' || e.type === 'radio') { if (e.checked !== (text === 'true')) e.click(); return {}; }
  const own = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(e), 'value'); e.focus(); own?.set ? own.set.call(e, text) : e.value = text;
  for (const t of ['input', 'change']) e.dispatchEvent(new Event(t, { bubbles: true })); return {};
};
// One colour everywhere means that there is nothing to see.
const COLOURS = async data => {
  const b = await createImageBitmap(new Blob([Uint8Array.from(atob(data), c => c.charCodeAt(0))], { type: 'image/png' })), c = new OffscreenCanvas(b.width, b.height).getContext('2d'); c.drawImage(b, 0, 0);
  const p = new Uint32Array(c.getImageData(0, 0, b.width, b.height).data.buffer), seen = new Set(); for (let i = 0; i < p.length && seen.size < 3; i++) seen.add(p[i]); return seen.size;
};
const number = v => { const m = /-?\d[\d,]*(\.\d+)?/.exec(v ?? ''); return m ? Number(m[0].replaceAll(',', '')) : NaN; };
const fits = (s, now, before) => ({ equals: () => (now ?? '') === s.value || s.value !== '' && !/[^\d.,-]/.test(s.value) && number(now) === number(s.value) && !/[^\d.,\s-]/.test(now ?? 'x'), contains: () => (now ?? '').includes(s.value), more: () => number(now) > number(before), less: () => number(now) < number(before), changed: () => now !== before })[s.is]();

class Wrong extends Error {}
// Plays one test on a freshly loaded page. Without `real` nothing is clicked or typed, to see whether the test notices.
async function play(b, test, { real, speed }) {
  const checks = test.steps.filter(s => s.do === 'check'), key = s => `${s.on}\n${s.read ?? ''}`, before = new Map(); let held, at = { x: 1, y: 1 };
  const read = async s => { const r = await b.call(READ, s.on, s.read ?? ''); return r; };
  const place = async (s, where, strict = true) => { const p = await b.call(PLACE, s.on ?? '', where ?? [.5, .5]); if (p.missing) throw new Wrong(`there is no ${s.on} on the page`); if (p.hidden) throw new Wrong(`${s.on} cannot be seen, so nobody can click it`); if (p.over && strict) throw new Wrong(`${s.on} is covered by ${p.over}, so a click does not reach it`); return p; };
  const mouse = (type, p, s = {}, clickCount = 1) => { const button = s.button ?? 'left', down = type === 'mousePressed' || type === 'mouseMoved' && held; return b.send('Input.dispatchMouseEvent', { type, x: p.x, y: p.y, button: type === 'mouseMoved' && !held ? 'none' : button, buttons: down ? button === 'right' ? 2 : 1 : 0, clickCount: type === 'mouseMoved' ? 0 : clickCount, pointerType: 'mouse' }); };
  const release = async () => { if (held) { const s = held; held = undefined; await mouse('mouseReleased', at, s); } };
  try {
    for (const [i, s] of test.steps.entries()) {
      const fail = text => { throw new Wrong(`step ${i + 1} (${s.do === 'check' ? wanted(s) : act(s)}): ${text}`); };
      try {
        if (s.do === 'wait') { await wait(s.ms ?? 500); continue; }
        if (s.do === 'check') {
          if (s.is === 'same') { const a = await read(s); await wait(700); const z = await read(s); if (a.missing) fail(`there is no ${s.on} on the page`); if (a.value !== z.value) fail(`it went from "${line(a.value ?? 'nothing')}" to "${line(z.value ?? 'nothing')}"`); continue; }
          const end = Date.now() + (real ? 2000 : 500); let now;
          do { now = await read(s); if (!now.missing && fits(s, now.value, before.get(key(s)))) break; await wait(60); } while (Date.now() < end);
          if (now.missing) fail(`there is no ${s.on} on the page`);
          if (!fits(s, now.value, before.get(key(s)))) fail(`it shows ${now.value === null ? 'nothing' : `"${line(now.value)}"`}${['more', 'less', 'changed'].includes(s.is) ? `, and before the action it was ${before.get(key(s)) == null ? 'nothing' : `"${line(before.get(key(s)))}"`}` : ''}`);
          continue;
        }
        // "Goes up" and "changes" compare with the moment just before this action.
        if (s.do !== 'release' && !held) for (const c of checks) {
          let v = (await read(c)).value;
          // Many pages fill in their numbers a moment after they open.
          if (/^(more|less)$/.test(c.is) && c.read !== 'visible') for (let k = 0; k < 25 && v !== undefined && Number.isNaN(number(v)); k++) { await wait(80); v = (await read(c)).value; }
          before.set(key(c), v);
        }
        if (!real) { await wait(s.do === 'hold' ? s.ms ?? 800 : 100); continue; }
        if (s.do === 'release') await release();
        else if (s.do === 'key') { const k = keyOf(s.key); await b.send('Input.dispatchKeyEvent', { type: 'keyDown', ...k }); await b.send('Input.dispatchKeyEvent', { type: 'keyUp', ...k, text: undefined }); }
        else if (s.do === 'set') { if ((await b.call(SET, s.on, s.text)).missing) fail(`there is no ${s.on} on the page`); }
        else {
          at = await place(s, s.at, s.do !== 'move'); await mouse('mouseMoved', at);
          if (s.do === 'click' || s.do === 'double-click' || s.do === 'type') for (let c = 1; c <= (s.do === 'double-click' ? 2 : 1); c++) { await mouse('mousePressed', at, s, c); await wait(40); await mouse('mouseReleased', at, s, c); }
          if (s.do === 'type') { await b.call(on => { const e = document.querySelector(on); e.focus(); e.select?.(); }, s.on); await b.send('Input.insertText', { text: s.text }); }
          // Held means held still: the mouse does not move at all.
          if (s.do === 'hold') { await mouse('mousePressed', at, s); held = s; await wait(s.ms ?? 800); }
          if (s.do === 'drag') {
            const to = await place(s, s.to, false), from = at, ms = (s.speed ?? speed) === 'slow' ? 800 : 100, parts = 10; await mouse('mousePressed', from, s); held = s;
            for (let k = 1; k <= parts; k++) { const due = Date.now() + ms / parts; at = { x: from.x + (to.x - from.x) * k / parts, y: from.y + (to.y - from.y) * k / parts }; await mouse('mouseMoved', at, s); await wait(Math.max(0, due - Date.now())); }
            await release();
          }
        }
      } catch (error) { if (error instanceof Wrong && !error.message.startsWith('step ')) fail(error.message); throw error; }
    }
  } finally { await release().catch(() => {}); }
}

const OFFLINE = /\boff-?line\b|\bself-?contained\b|\bno (external|outside|online) |\bno (cdns?|internet|network)\b|\bwithout (the |an? )?(internet|network|cdn)/i;
export const wantsOffline = words => OFFLINE.test(words);

// Opens the pages and plays their tests. Returns results in the same form as other checks, and what is known about each test.
export async function tryPages({ subprocess, root, pages, tests = {}, offline = false, signal, temp = tmpdir(), program = edge(), maxMs = 90e3, say = () => {} }) {
  const results = [], about = [], late = AbortSignal.timeout(maxMs), stop = signal ? AbortSignal.any([signal, late]) : late; let b;
  const push = (id, label, from, bad, good, status) => { const output = bad.join('\n'); results.push({ id, label, command: 'opened in Microsoft Edge', status: status ?? (bad.length ? 'failed' : 'passed'), output, summary: status ? '' : good, signature: signature(output), ms: Date.now() - from }); };
  try { b = await openEdge({ subprocess, program, signal: stop, temp }); }
  catch (error) { push(`page:${pages[0].file}`, `Web page ${pages[0].file}`, Date.now(), [String(error?.message ?? error)], '', signal?.aborted ? 'stopped' : 'missing'); return { results, about }; }
  try {
    for (const p of pages) {
      const server = await serve(join(root, p.site)), from = Date.now(), url = `${server.origin}/${(p.site ? p.file.slice(p.site.length + 1) : p.file).split('/').map(encodeURIComponent).join('/')}`;
      let log, loaded; const fresh = () => { log = { errors: new Set(), outside: new Set() }; loaded = false; };
      const short = u => u.startsWith(server.origin) ? decodeURIComponent(u.slice(server.origin.length + 1)) || p.file : u;
      const hear = (method, v) => {
        if (method === 'Page.loadEventFired') loaded = true;
        else if (method === 'Page.javascriptDialogOpening') b.send('Page.handleJavaScriptDialog', { accept: true, promptText: v.defaultPrompt }).catch(() => {});
        else if (method === 'Runtime.exceptionThrown') { const d = v.exceptionDetails; if (log.errors.size < 8) log.errors.add(`${line(d.exception?.description?.split('\n')[0] ?? d.exception?.value ?? d.text, 300)}${d.url ? ` (${short(d.url)}, line ${d.lineNumber + 1})` : ''}`); }
        else if (method === 'Network.requestWillBeSent') { if (/^(https?|wss?):/.test(v.request.url) && !v.request.url.startsWith(server.origin)) log.outside.add(new URL(v.request.url).host); }
        else if (method === 'Network.responseReceived') { if (v.response.url.startsWith(server.origin) && v.response.status >= 400 && !/favicon|\.map$/.test(v.response.url) && log.errors.size < 8) log.errors.add(`This file is missing: ${short(v.response.url)}`); }
      };
      const visit = async () => {
        await b.send('Page.navigate', { url: 'about:blank' }); await b.send('Storage.clearDataForOrigin', { origin: server.origin, storageTypes: 'all' });
        await wait(30); fresh(); await b.send('Page.navigate', { url }); for (let i = 0; i < 160 && !loaded; i++) { stop.throwIfAborted(); await wait(50); } await wait(350);
      };
      fresh(); b.heard.push(hear);
      try {
        await visit();
        const bad = [...log.errors]; if (!loaded) bad.push('The page did not finish loading within 8 seconds.');
        const shot = await b.send('Page.captureScreenshot', { format: 'png' });
        if (shot.data && await b.call(COLOURS, shot.data).catch(() => 2) < 2) { await wait(1500); const again = await b.send('Page.captureScreenshot', { format: 'png' }); if (await b.call(COLOURS, again.data).catch(() => 2) < 2) bad.push('The page stays empty: there is nothing to see.'); }
        if (offline && log.outside.size) bad.push(`The user asked for a page that works without the internet, but it loads something from ${[...log.outside].slice(0, 5).join(', ')}.`);
        push(`page:${p.file}`, `Web page ${p.file}`, from, bad, 'opens without errors');
        const mine = tests[p.file] ?? []; if (!mine.length || bad.length) continue;
        say(); const start = Date.now(), failed = []; let good = 0;
        for (const t of mine) {
          const speeds = t.steps.some(s => s.do === 'drag' && !s.speed) ? ['quick', 'slow'] : ['quick'], out = [];
          for (const speed of speeds) {
            await visit(); let why;
            try { await play(b, t, { real: true, speed }); } catch (error) { if (stop.aborted) throw error; why = error.message; }
            if (!why && log.errors.size) why = `the page reported an error: ${[...log.errors][0]}`;
            if (why) out.push({ speed, why });
          }
          const text = out.length ? `${out[0].why}${speeds.length > 1 ? out.length > 1 ? ' (with a quick and a slow drag)' : ` (only with a ${out[0].speed} drag, the ${out[0].speed === 'slow' ? 'quick' : 'slow'} one works)` : ''}` : undefined;
          let easy; if (!text) { good++; await visit(); easy = await play(b, t, { real: false }).then(() => true, error => { if (stop.aborted) throw error; return false; }); } else failed.push(`${t.name}: ${text}`);
          about.push({ file: p.file, name: t.name, text: describe(t), ok: !text, ...(text ? { why: text } : {}), ...(easy ? { easy } : {}) });
        }
        push(`test:page:${p.file}${p.site ? `@${p.site}` : ''}`, `Using the page ${p.file}`, start, failed, '');
        results.at(-1).summary = [failed.length && `${failed.length} failed`, `${good} passed`].filter(Boolean).join(', ');
      } finally { b.heard.splice(b.heard.indexOf(hear), 1); server.close(); }
    }
  } catch (error) {
    const p = pages.find(p => !results.some(r => r.id.startsWith(`test:page:${p.file}`))) ?? pages[0];
    push(`page-end:${p.file}`, `Web page ${p.file}`, Date.now(), [stop.aborted ? '' : String(error?.message ?? error)].filter(Boolean), '', signal?.aborted ? 'stopped' : late.aborted ? 'timeout' : /did not react/.test(error?.message) ? undefined : 'missing');
  } finally { await b.close(); }
  return { results, about };
}
