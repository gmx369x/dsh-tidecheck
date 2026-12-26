// Opens the copy in a hidden Microsoft Edge and collects what goes wrong on the page.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { hide } from './health.js';

const wait = ms => new Promise(r => setTimeout(r, ms));
export const edge = (env = process.env) => [env['ProgramFiles(x86)'], env.ProgramFiles, env.LOCALAPPDATA].filter(Boolean).map(d => join(d, 'Microsoft', 'Edge', 'Application', 'msedge.exe')).find(existsSync);

// The app lists page parts that did not start in one warning, a line for each.
export const bootFaults = text => /did not activate/.test(text) ? text.split('\n').slice(1).map(l => l.match(/^\s*(\S+): failed: (.+)$/)).filter(Boolean).map(m => ({ plugin: m[1], text: hide(m[2]).slice(0, 300) })) : [];

// Which plugin does this text name? The app sends many plugins as one file, and such an address says nothing.
export function named(text, plugins) {
  const seen = text.replace(/%40/gi, '@').replace(/%2f/gi, '/').replaceAll('\\', '/').replace(/\S*\?\?\S*/g, '');
  return [...plugins].sort((a, b) => b.length - a.length).find(p => new RegExp(`(^|[^\\w@-])${p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\w-])`).test(seen));
}

// Runs in the page: finds the plugin whose code stands at this place of a combined file.
const AT = async (url, line, column) => {
  const lines = (await (await fetch(url)).text()).split('\n'), before = lines.slice(0, line).join('\n') + '\n' + (lines[line] ?? '').slice(0, column);
  return [...before.matchAll(/__ModuleLoader__\.load\(\s*\{\s*["']?id["']?\s*:\s*["'`]([^"'`]+)/g)].at(-1)?.[1];
};

// `launch(argv)` starts a program that ends with the rehearsal.
export async function lookAtScreen({ launch, dir, url, plugins, signal, program = edge() }) {
  const no = { tested: false, errors: [] };
  if (!program || typeof WebSocket === 'undefined') return no;
  await launch([program, '--headless=new', '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--disable-sync', '--disable-background-networking', '--mute-audio', '--remote-debugging-port=0', `--user-data-dir=${dir}`, 'about:blank']);
  let port; for (let i = 0; i < 60 && !port && !signal.aborted; i++) { await wait(250); try { port = readFileSync(join(dir, 'DevToolsActivePort'), 'utf8').split('\n')[0]; } catch {} }
  if (!port) return no;
  const page = (await (await fetch(`http://127.0.0.1:${port}/json`, { signal })).json()).find(t => t.type === 'page'); if (!page) return no;
  const ws = new WebSocket(page.webSocketDebuggerUrl), waiting = new Map(), errors = []; let n = 0;
  await new Promise((ok, bad) => { ws.onopen = ok; ws.onerror = () => bad(new Error('Edge did not answer')); });
  const send = (method, params = {}) => new Promise((ok, bad) => { const id = ++n, t = setTimeout(() => { waiting.delete(id); bad(new Error('Edge did not answer')); }, 15e3); waiting.set(id, r => { clearTimeout(t); ok(r); }); ws.send(JSON.stringify({ id, method, params })); });
  const found = [], add = (text, stack, at) => { if (found.length < 100) found.push({ text: String(text), frames: [...(at ? [at] : []), ...(stack?.callFrames ?? [])].filter(f => f.url) }); };
  const push = (plugin, text) => { const line = hide(text).split('\n')[0].slice(0, 300); if (line && !errors.some(e => e.text === line && e.plugin === plugin)) errors.push({ plugin, text: line }); };
  async function blame({ text, frames }) {
    for (const f of frames.slice(0, 8)) {
      const direct = named(f.url, plugins); if (direct) return direct;
      if (!f.url.includes('??')) continue;
      const id = (await send('Runtime.evaluate', { awaitPromise: true, returnByValue: true, expression: `(${AT})(${JSON.stringify(f.url)}, ${f.lineNumber}, ${f.columnNumber})` })).result?.value;
      if (plugins.includes(id)) return id;
    }
    return named(text, plugins);
  }
  ws.onmessage = e => {
    const m = JSON.parse(e.data), p = m.params;
    if (m.id) { waiting.get(m.id)?.(m.result ?? {}); waiting.delete(m.id); }
    else if (m.method === 'Runtime.exceptionThrown') { const d = p.exceptionDetails; add(d.exception?.description ?? d.text, d.stackTrace, d); }
    else if (m.method === 'Runtime.consoleAPICalled' && /^(error|warning)$/.test(p.type)) {
      const text = p.args.map(a => a.description ?? a.value ?? '').join(' '), parts = bootFaults(text);
      if (parts.length) for (const f of parts) push(f.plugin, f.text); else if (p.type === 'error') add(text, p.stackTrace);
    }
  };
  try {
    await send('Runtime.enable'); await send('Page.enable'); await send('Page.navigate', { url });
    // Ready when the message box is there. Then a little longer, because parts of plugins load late.
    let ready = false;
    for (let i = 0; i < 80 && !ready && !signal.aborted; i++) { await wait(250); ready = (await send('Runtime.evaluate', { returnByValue: true, expression: `!!document.querySelector('[data-composer-input],textarea,[contenteditable=true]')` })).result?.value === true; }
    if (signal.aborted) return no;
    if (!ready) errors.push({ text: 'The page did not show the message box within 20 seconds.' }); else await wait(3500);
    for (const f of found) push(await blame(f).catch(() => named(f.text, plugins)), f.text);
    return { tested: true, errors };
  } finally { try { ws.send(JSON.stringify({ id: ++n, method: 'Browser.close' })); } catch {} setTimeout(() => ws.close(), 300); }
}
