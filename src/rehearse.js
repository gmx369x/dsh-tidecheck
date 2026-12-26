// Tries a plugin change in a separate copy of the plugin setup. The real setup is only read.
import { createHash, randomUUID } from 'node:crypto';
import { createServer } from 'node:net';
import { cp, mkdir, readFile, readdir, realpath, rm, stat, writeFile } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { hide, isSecret } from './health.js';
import { judge } from './judge.js';
import { lookAtScreen } from './screen.js';

const PREFIX = 'tidecheck-rehearsal-', FILES = ['package.json', 'pnpm-lock.yaml', 'pnpm-workspace.yaml', 'cordis.yml', 'compatibility.json'];
const MIN = 60e3, wait = ms => new Promise(r => setTimeout(r, ms));
export const STEPS = ['Copying your plugins', 'Checking today\'s setup', 'Installing the new version', 'Starting with the new version', 'Comparing', 'Cleaning up'];

// Text values with a secret-sounding name are replaced, and everything below such a name. Numbers, switches and the shape stay.
const LITERAL = /^(true|false|null|~|-?\d+(\.\d+)?|\{\s*\}|\[\s*\])$/;
export function maskYaml(text) {
  const out = []; let below, block;
  for (const line of text.replace(/\r/g, '').split('\n')) {
    const depth = line.search(/\S/);
    if (depth < 0) { if (block === undefined) out.push(line); continue; }
    if (block !== undefined) { if (depth > block) continue; block = undefined; }
    if (below !== undefined && (depth < below || depth === below && !/^\s*- /.test(line))) below = undefined;
    const pair = line.match(/^(\s*(?:- )*["']?([\w.$-]+)["']?\s*:)(?:\s+(.*))?$/), item = !pair && line.match(/^(\s*(?:- )+)(.+)$/);
    const value = (pair ? pair[3] ?? '' : item?.[2] ?? line).trim(), secret = below !== undefined || pair && isSecret(pair[2]);
    if (!secret) { out.push(line.replace(/([{,]\s*["']?([\w.$-]+)["']?\s*:\s*)("[^"]*"|'[^']*'|[^\s{["'][^,}\]]*)/g, (all, head, name, v) => isSecret(name) && !LITERAL.test(v.trim()) ? `${head}rehearsal` : all)); continue; }
    if (!value) { out.push(line); below ??= depth; continue; }
    if (LITERAL.test(value)) { out.push(line); continue; }
    if (/^[|>]/.test(value)) block = depth;
    if (pair || item) out.push(`${pair ? pair[1] + ' ' : item[1]}${/^\{/.test(value) ? '{}' : /^\[/.test(value) ? '[]' : 'rehearsal'}`);
  }
  return out.join('\n');
}

// The copy runs as the web version of the app, so the desktop-only part is left out.
export function copyManifest(json) {
  const all = json.dsh?.profile?.bundles ?? [], bundles = all.filter(b => b !== '@deepseek-ai/dsh-desktop-host');
  if (!bundles.includes('@deepseek-ai/dsh-web-app')) bundles.splice(1, 0, '@deepseek-ai/dsh-web-app');
  return { ...json, name: 'dsh-profile-web', dsh: { ...json.dsh, profile: { ...json.dsh?.profile, bundles } } };
}

// pnpm normally shares files between folders. Then a plugin in the copy could touch the files of the running app.
export const ownFiles = text => [...(text ?? '').replace(/\r/g, '').split('\n').filter(l => l.trim() && !/^packageImportMethod\s*:/.test(l)), 'packageImportMethod: copy'].join('\n') + '\n';

// A package name, a name with a version, or a link. Nothing that could be read as an option.
export const goodSpec = s => typeof s === 'string' && s.length <= 300 && (/^(@[a-z0-9._~-]+\/)?[a-z0-9._~][a-z0-9._~-]*(@[\w.^~<>=*-]+)?$/i.test(s) || /^https:\/\/[^\s"'`<>|&;$]+$/.test(s) || /^github:[\w.-]+\/[\w.-]+(#[\w./-]+)?$/.test(s) || /^file:[A-Za-z]:[\\/][^"'`<>|&;$]+\.tgz$/.test(s));
export const targetOf = s => s.match(/^((?:@[^/@]+\/)?[^@/:]+)(?:@.*)?$/)?.[1] ?? s.split('#')[0].replace(/\.git$|\/$/, '').split(/[\\/]/).at(-1);

// The newest version of an installed plugin, from where it came. Asking the registry for a GitHub plugin could bring a stranger's package with the same name.
export function newest(name, deps) {
  const from = typeof name === 'string' && Object.hasOwn(deps, name) ? String(deps[name]) : undefined;
  if (from === undefined) return { error: 'This plugin is not in your plugin list.' };
  if (/^(file|link|workspace):/.test(from)) return { error: 'This plugin was installed from a file on this PC, so its newest version is not known. Choose "Another plugin or a link" and paste its link.' };
  return { spec: /^[\^~<>=v]*\d|^(\*|latest|npm:.*)$/.test(from) ? `${name}@latest` : from };
}

const freePort = () => new Promise((ok, no) => { const s = createServer(); s.once('error', no); s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => ok(port)); }); });

export async function tidyUp(root = tmpdir(), age = 30 * MIN) {
  for (const n of await readdir(root).catch(() => [])) if (n.startsWith(PREFIX)) {
    const p = join(root, n); try { if (Date.now() - (await stat(p)).mtimeMs >= age) await rm(p, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }); } catch {}
  }
}

export function makeRehearsal({ subprocess, profile, dir, node = process.execPath, cli = join(dirname(resolve(process.argv[1])), 'cli.js'), log = () => {}, temp = tmpdir(), screen = lookAtScreen, times = {} }) {
  const limit = { copy: 3 * MIN, install: 5 * MIN, start: 2 * MIN, ...times };
  let state = { step: -1 }, stopper, busy;

  async function run(argv, { cwd, env = {}, ms, signal, bytes = 200e3 }) {
    const late = AbortSignal.timeout(ms), stop = AbortSignal.any([signal, late]);
    const collect = { maxBytes: bytes }, handle = await subprocess.spawn({ argv, cwd, stdio: { stdin: 'ignore', stdout: collect, stderr: collect }, graceMs: 1000, signal: stop, env });
    const text = part => { try { return handle.collected?.[part]?.readFrom(0).text ?? ''; } catch { return ''; } };
    const done = handle.done.then(o => o?.exitCode, () => undefined);
    return { done, text: () => text('stdout') + '\n' + text('stderr'), late: () => late.aborted };
  }

  async function copy(from, to, signal) {
    await mkdir(to, { recursive: true });
    if (process.platform !== 'win32') return cp(from, to, { recursive: true, verbatimSymlinks: true });
    // Windows' own copier, eight files at a time. Codes below 8 mean that it worked.
    const p = await run(['robocopy.exe', from, to, '/E', '/MT:8', '/SJ', '/SL', '/R:1', '/W:1', '/NFL', '/NDL', '/NJH', '/NJS', '/NP'], { cwd: dirname(to), ms: limit.copy, signal });
    const code = await p.done; if (!(code < 8)) throw new Error('The copy could not be made.');
  }

  // pnpm keeps the address of the folder it installed into. In the copy that must be the copy.
  async function moved(modules) {
    const note = join(modules, '.modules.yaml');
    try { const v = JSON.parse(await readFile(note, 'utf8')); if (v.virtualStoreDir) await writeFile(note, JSON.stringify({ ...v, virtualStoreDir: join(modules, '.pnpm') }, null, 2)); } catch {}
    await rm(join(modules, '.pnpm-workspace-state-v1.json'), { force: true });
  }

  const appEnv = home => ({ ELECTRON_RUN_AS_NODE: '1', DSH_HOME: home, DSH_UNDO_NO_DESKTOP: '1', TIDECHECK_REHEARSAL: '1', REHEARSAL_KEY: 'x', NO_COLOR: '1' });
  const app = args => [node, '--expose-internals', cli, ...args];

  async function start({ home, web, base, signal, quick }) {
    // The copy is stopped hard after every start. Some plugins count that as a crash and change the setup, so each start gets a clean folder.
    for (const n of await readdir(home)) if (n !== 'profiles') await rm(join(home, n), { recursive: true, force: true, maxRetries: 10, retryDelay: 300 }).catch(() => {});
    const id = randomUUID().slice(0, 8), report = join(home, `report-${id}.json`), work = join(home, `work-${id}`), [ai, port] = [await freePort(), await freePort()];
    await mkdir(work, { recursive: true });
    // The probe gets a folder of its own, so the app does not take it for a second TideCheck.
    const own = join(home, 'probe'); await mkdir(own, { recursive: true }); await writeFile(join(own, 'package.json'), '{"name":"tidecheck-rehearsal-probe","private":true,"type":"module"}');
    for (const f of ['probe.js', 'health.js']) await writeFile(join(own, f), await readFile(new URL('./' + f, import.meta.url)));
    const probe = pathToFileURL(join(own, 'probe.js')).href;
    const text = JSON.stringify; // JSON is also YAML
    await writeFile(join(web, 'cordis.patch.yml'), `${base}\n- id: llm-pi-ai\n  config: ${text({ providers: { rehearsal: { displayName: 'Rehearsal', apiKeyEnv: 'REHEARSAL_KEY', api: 'openai-completions', baseURL: `http://127.0.0.1:${ai}/v1`, models: [{ id: 'rehearsal', name: 'rehearsal', contextWindow: 200000, maxTokens: 4000 }] } } })}\n- id: agent-default-model\n  config: ${text({ provider: 'rehearsal', model: 'rehearsal' })}\n- insert:\n    - ${text({ id: 'tidecheck-rehearsal', name: probe, config: { report, cwd: work, port: ai, quick: !!quick } })}\n`);
    const ending = new AbortController(), stop = AbortSignal.any([signal, ending.signal]);
    const p = await run(app(['web', '--no-open', '--port', String(port)]), { cwd: work, env: appEnv(home), ms: limit.start, signal: stop });
    let ended = false; p.done.then(() => { ended = true; });
    const read = async () => { try { return JSON.parse(await readFile(report, 'utf8')); } catch { return undefined; } };
    try {
      let out, page;
      while (!ended && !signal.aborted && !(out && (quick || page))) {
        await wait(250); out ??= await read();
        const url = !quick && !page && p.text().match(/http:\/\/127\.0\.0\.1:\d+\/\S*/)?.[0];
        // First the chats, then the screen: both at once would make the times unreliable.
        if (url && out?.started) page = screen({ launch: argv => run(argv, { cwd: home, ms: MIN, signal: stop }), dir: join(home, `edge-${id}`), url, plugins: Object.keys(out.plugins), signal: stop }).catch(e => { log(`TideCheck rehearsal, screen: ${e?.message}`); return { tested: false, errors: [] }; });
        else if (out && !out.started) break;
      }
      signal.throwIfAborted(); out ??= await read();
      if (!out?.started) {
        const lines = hide(out?.fatal ?? p.text()).split('\n').map(l => l.trim()).filter(Boolean), line = lines.find(l => /error|cannot|failed/i.test(l)) ?? lines.at(-1);
        return { started: false, late: p.late(), output: line?.slice(0, 300) };
      }
      if (out.fatal) out.failed.push({ text: out.fatal.split('\n')[0] });
      return { ...out, screen: page ? await page : { tested: false, errors: [] } };
    } finally { ending.abort(); await Promise.race([p.done, wait(6000)]); }
  }

  async function rehearse(spec, signal) {
    // The full address: Windows may give a short form such as USERNA~1, which pnpm does not accept.
    let target = targetOf(spec); const home = join(await realpath(temp).catch(() => temp), PREFIX + randomUUID().slice(0, 8)), web = join(home, 'profiles', 'web');
    const go = step => { signal.throwIfAborted(); state = { ...state, step }; };
    const untested = text => ({ state: 'untested', title: 'Could not be tested', points: [text] });
    try {
      go(0);
      const files = {}; for (const f of FILES) files[f] = await readFile(join(profile, f), 'utf8').catch(() => undefined);
      const patch = await readFile(join(profile, 'cordis.patch.yml'), 'utf8').catch(() => '');
      await copy(join(profile, 'node_modules'), join(web, 'node_modules'), signal);
      for (const [f, text] of Object.entries(files)) if (text !== undefined) await writeFile(join(web, f), f === 'package.json' ? JSON.stringify(copyManifest(JSON.parse(text)), null, 2) : text);
      await writeFile(join(web, 'pnpm-workspace.yaml'), ownFiles(files['pnpm-workspace.yaml']));
      await moved(join(web, 'node_modules'));
      const base = maskYaml(patch).replace(/^\s*\[\s*\]\s*$/m, '');
      go(1);
      const mark = createHash('sha256').update(JSON.stringify([files, patch, node, ...await Promise.all(['probe.js', 'screen.js'].map(f => readFile(new URL('./' + f, import.meta.url), 'utf8')))])).digest('hex'), kept = join(dir, 'rehearsal-today.json');
      let before; try { const v = JSON.parse(await readFile(kept, 'utf8')); if (v.mark === mark) before = v.report; } catch {}
      if (!before) {
        before = await start({ home, web, base, signal });
        if (before.started) {
          // The first start of a new copy is always slow, so the time comes from a second one.
          const again = await start({ home, web, base, signal, quick: true }); if (again.started) before.startMs = Math.min(before.startMs, again.startMs);
          await mkdir(dir, { recursive: true }); await writeFile(kept, JSON.stringify({ mark, report: before }));
        }
      }
      if (!before.started) return judge(before, before, { target });
      go(2);
      await writeFile(join(web, 'cordis.patch.yml'), /^- /m.test(base) ? base : '[]\n');
      const add = await run(app(['plugin', '--profile', 'web', 'add', spec]), { cwd: home, env: appEnv(home), ms: limit.install, signal });
      const code = await add.done; signal.throwIfAborted();
      if (code !== 0) {
        const lines = hide(add.text()).split('\n').map(l => l.trim()).filter(Boolean), why = lines.find(l => /ERR_|error|not found|cannot|unsupported|incompatible/i.test(l)) ?? lines.at(-1) ?? '';
        return untested(add.late() ? 'The download took longer than 5 minutes.' : `It could not be installed in the copy. ${why.slice(0, 300)}`);
      }
      try {
        const old = JSON.parse(files['package.json']).dependencies ?? {}, now = JSON.parse(await readFile(join(web, 'package.json'), 'utf8')).dependencies ?? {};
        const fresh = Object.keys(now).filter(n => old[n] !== now[n]); if (fresh.length && !fresh.includes(target)) target = fresh[0];
      } catch {}
      go(3);
      let after = await start({ home, web, base, signal });
      if (after.started && judge(before, after, { target }).state === 'slower') { const again = await start({ home, web, base, signal, quick: true }); if (again.started) after.startMs = Math.min(after.startMs, again.startMs); }
      go(4);
      const now = after.plugins ?? {}, changed = Object.keys(now).filter(n => now[n] !== before.plugins[n]), name = changed.find(n => n === target) ?? changed[0] ?? target;
      const result = judge(before, after, { target: name });
      if (after.started && !changed.length) result.points.unshift(`This is the version you already have${now[name] ? ` (${now[name]})` : ''}, so nothing changed.`);
      return { ...result, plugin: name, from: before.plugins[name], to: now[name], seconds: undefined };
    } finally {
      state = { ...state, step: 5 };
      await rm(home, { recursive: true, force: true, maxRetries: 10, retryDelay: 400 }).catch(e => log(`TideCheck rehearsal: the copy could not be removed yet: ${e?.message}`));
    }
  }

  return {
    state: () => state,
    start(spec) {
      if (busy) return false;
      const own = stopper = new AbortController(), at = Date.now(); state = { running: true, spec, at, step: 0 };
      busy = (async () => {
        let result;
        try { result = await rehearse(spec, own.signal); }
        catch (e) { result = own.signal.aborted ? undefined : { state: 'untested', title: 'Could not be tested', points: ['TideCheck had a problem. ' + hide(e?.message ?? e).split('\n')[0].slice(0, 200)] }; if (result) log(`TideCheck rehearsal: ${e?.stack ?? e}`); }
        state = { running: false, spec, at, took: Date.now() - at, result, stopped: own.signal.aborted }; busy = undefined;
      })();
      return true;
    },
    async stop() { stopper?.abort(); await busy; },
    done: () => busy,
  };
}
export const homeOf = () => process.env.DSH_HOME || join(homedir(), '.dsh');
