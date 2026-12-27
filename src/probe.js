// Runs only inside a rehearsal copy: looks at every plugin, has four pretend chats, writes a report. The pretend AI is in here too.
import { createServer } from 'node:http';
import { existsSync, renameSync, writeFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { hide, owner } from './health.js';

export const name = 'tidecheck-rehearsal';
export const inject = ['loader', 'agents', 'pluginManager'];
const NOTE = 'rehearsal-note.txt', TEXT = 'written by the rehearsal';
const words = m => typeof m.content === 'string' ? m.content : (m.content ?? []).map(c => c.text ?? '').join('');
const inTime = (promise, ms, text) => { let t; return Promise.race([promise, new Promise((_, no) => { t = setTimeout(() => no(new Error(text)), ms); })]).finally(() => clearTimeout(t)); };

// Which tool can do this? In PTC mode DeepSeek writes a small program instead of calling the tool directly.
function plan(tools, kind, cwd) {
  const file = join(cwd, NOTE).replaceAll('\\', '/'), args = kind === 'write' ? { file_path: file, content: TEXT } : { file_path: file };
  const fits = (t, a) => { const p = t.function.parameters?.properties ?? {}; return p.path && !p.file_path ? { path: a.file_path, ...(a.content && { content: a.content }) } : a; };
  const direct = tools.find(t => t.function.name === kind); if (direct) return [kind, fits(direct, args)];
  const ptc = tools.find(t => t.function.parameters?.properties?.code && !/^cua/.test(t.function.name));
  const extra = Object.fromEntries((ptc?.function.parameters.required ?? []).filter(k => k !== 'code').map(k => [k, 'Rehearsal']));
  return ptc && [ptc.function.name, { ...extra, code: `const r = await tools.${kind}(${JSON.stringify(args)});\nconsole.log(typeof r === 'string' ? r : JSON.stringify(r));` }];
}

export function pretend({ port, cwd, seen = () => {} }) {
  const server = createServer((req, res) => {
    let body = ''; req.on('data', d => { body += d; });
    req.on('end', () => {
      if (!/chat\/completions/.test(req.url)) return res.end('{"data":[]}');
      let ask; try { ask = JSON.parse(body); } catch { res.statusCode = 400; return res.end(); }
      const tools = ask.tools ?? [], from = ask.messages.map(m => m.role === 'user' && /REHEARSAL-/.test(words(m))).lastIndexOf(true);
      const job = from < 0 ? undefined : words(ask.messages[from]).match(/REHEARSAL-(\w+)/)[1], used = ask.messages.slice(from + 1).filter(m => m.role === 'tool');
      if (tools.length) seen({ job, bytes: body.length, tools, used: used.map(words) });
      const send = (delta, finish_reason = null) => res.write(`data: ${JSON.stringify({ id: 'r', object: 'chat.completion.chunk', created: 1, model: 'rehearsal', choices: [{ index: 0, delta, finish_reason }] })}\n\n`);
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      const call = tools.length && !used.length && (job === 'WRITE' || job === 'READ') && plan(tools, job.toLowerCase(), cwd);
      if (call) { send({ role: 'assistant', tool_calls: [{ index: 0, id: 'call_' + randomUUID().slice(0, 8), type: 'function', function: { name: call[0], arguments: JSON.stringify(call[1]) } }] }); send({}, 'tool_calls'); }
      else { send({ role: 'assistant', content: 'Done.' }); send({}, 'stop'); }
      res.end(`data: ${JSON.stringify({ id: 'r', object: 'chat.completion.chunk', created: 1, model: 'rehearsal', choices: [], usage: { prompt_tokens: 10, completion_tokens: 2, total_tokens: 12 } })}\n\ndata: [DONE]\n\n`);
    });
  });
  return new Promise((ok, no) => { server.once('error', no); server.listen(port, '127.0.0.1', () => ok(server)); });
}

// The first line, and the next one too when the first only announces it.
export const reason = text => { const [a = '', b = ''] = hide(text).split('\n').map(l => l.trim()).filter(Boolean); return (/:$/.test(a) ? `${a} ${b}` : a).slice(0, 300); };

// What is wrong with a plugin, in words. DeepSeek Harness 0.4 gives a code with details, older versions gave a text.
export const wrong = e => {
  if (typeof e !== 'object' || !e) return reason(e); const app = e.incompatible?.[0]?.runtimeVersion;
  if (e.code === 'incompatible-version' || app) return `This version does not work with DeepSeek Harness${app ? ' ' + app : ''}, so the app switched it off. Look for an update of the plugin.`;
  if (e.code === 'unsupported-platform') return 'This plugin does not work on this kind of computer.'; if (e.code === 'not-bundle') return 'The files of this plugin are missing or damaged. Install it again.';
  return reason(e.message ?? e.diagnostic ?? e.code ?? 'No reason was given.');
};

// The state of every plugin of the user, the same way for the health page and the rehearsal.
export async function look(ctx) {
  const bundles = (await ctx.pluginManager.listBundles()).filter(b => b.enabled), mine = bundles.filter(b => !b.name.startsWith('@deepseek-ai/'));
  const plugins = mine.map(b => b.name), home = new Map(mine.flatMap(b => (b.rows ?? []).map(r => [r.moduleName, b.name])));
  const who = (entry, stack) => home.get(entry) ?? owner({ entry, stack, plugins });
  const failed = mine.filter(b => b.error).map(b => ({ plugin: b.name, text: wrong(b.error) }));
  for (const e of await ctx.pluginManager.listPlugins()) {
    if (!e.enabled || e.fiberPhase !== 'failed' && !(e.fiberPhase === null && e.diagnostic)) continue;
    const plugin = who(e.moduleName) ?? (e.moduleName.startsWith('@deepseek-ai/') ? undefined : e.moduleName);
    if (!failed.some(f => f.plugin && f.plugin === plugin)) failed.push({ plugin, text: reason(e.diagnostic ?? 'No reason was given.') });
  }
  return { app: bundles.find(b => b.name === '@deepseek-ai/dsh-base')?.version ?? 'unknown', plugins: Object.fromEntries(mine.map(b => [b.name, b.version ?? 'unknown'])), failed, who };
}
export const problem = (message, who) => {
  const error = message.args.find(a => a instanceof Error), text = error ? error.message : String(message.args[0]).replace(/%[a-zA-Z]/g, () => '…');
  return { plugin: who(message.fiber?.deref?.()?.entry?.options?.name, error?.stack), text: hide(text).split('\n').find(l => l.trim())?.trim().slice(0, 300) ?? 'Unknown problem' };
};

export function apply(ctx, { report, port, cwd, quick }) {
  // The app may restart its parts shortly after the start. Then this runs again from the beginning, and the first attempt is forgotten.
  const life = globalThis.__tidecheckRehearsal ??= { runs: 0 }; life.runs++;
  let gone = false; ctx.effect(() => () => { gone = true; });
  const logs = [], out = { started: false, chats: [], runs: life.runs };
  ctx.logger.exporter({ levels: { default: 0 }, export: m => { if (logs.length < 200) logs.push(m); } });
  const save = () => { if (gone) return; writeFileSync(report + '.tmp', JSON.stringify(out)); renameSync(report + '.tmp', report); };
  async function work() {
    const requests = []; let server;
    for (let i = 0; !server; i++) try { server = await pretend({ port, cwd, seen: r => requests.push(r) }); } catch (e) { if (i > 20) throw e; await new Promise(r => setTimeout(r, 250)); }
    const close = () => { server.close(); server.closeAllConnections(); };
    if (gone) return close(); ctx.effect(() => close);
    await ctx.loader.await(); life.startMs ??= Math.round(performance.now()); out.startMs = life.startMs;
    const found = await look(ctx); Object.assign(out, { started: true, app: found.app, plugins: found.plugins, failed: found.failed });
    const model = { provider: 'rehearsal', model: 'rehearsal' }, presets = ctx.get('agentPresets'), agentPreset = presets && (await presets.resolve(undefined)).id;
    out.preset = agentPreset;
    if (quick) return; // only the start is measured
    const open = async () => (await ctx.agents.create({ sessionId: 'session-' + randomUUID(), agentOptions: model, meta: { cwd, ...(agentPreset && { agentPreset }) }, setup: async c => { if (agentPreset) await presets.mount(c, agentPreset); } })).agent;
    let talk;
    // One failure can be chance. Only a chat that fails twice counts.
    async function chat(name, job, again) {
      if (gone || await once(name, job, again) || gone) return;
      const first = out.chats.pop(); if (!await once(name, job, again)) return; out.chats.at(-1).retried = first.error;
    }
    async function once(name, job, again) {
      const from = performance.now(), before = requests.length; let error, off = () => {};
      try {
        const agent = again ? talk : await inTime(open(), 20e3, 'The chat did not open.'); if (job === 'TALK') talk = agent;
        await inTime(agent.whenIdle(), 20e3, 'The chat was never ready.');
        const ends = [], a = ctx.on('agent/error', e => { if (e.agent === agent) error = e.error; }), b = ctx.on('session/event', (s, e) => { if (s === agent.session && e.type === 'turn/end') ends.push(e.data?.reason?.kind); });
        off = () => { a(); b(); };
        agent.followup({ id: randomUUID(), role: 'user', content: [{ type: 'text', text: `REHEARSAL-${job}` }], source: { kind: 'user' } });
        await inTime(agent.whenIdle(), 30e3, 'The chat did not end within 30 seconds.');
        if (error) throw error;
        if (ends.at(-1) !== 'completed') throw new Error(`The chat ended with "${ends.at(-1) ?? 'nothing'}".`);
        const mine = requests.slice(before).filter(r => r.job === job);
        if (!mine.length) throw new Error('The message never reached the AI.');
        if (job === 'WRITE' && !existsSync(join(cwd, NOTE))) throw new Error('DeepSeek could not write a file. ' + (mine.at(-1).used.at(-1) ?? 'It has no tool for it.').slice(0, 200));
        if (job === 'READ' && !mine.at(-1).used.join().includes(TEXT)) throw new Error('DeepSeek could not read a file. ' + (mine.at(-1).used.at(-1) ?? 'It has no tool for it.').slice(0, 200));
        out.chats.push({ name, ms: Math.round(performance.now() - from) }); return true;
      } catch (e) { out.chats.push({ name, ms: Math.round(performance.now() - from), error: hide(e?.message ?? e).split('\n')[0].slice(0, 300), plugin: found.who(undefined, e?.stack) }); }
      finally { off(); }
    }
    await chat('Talk', 'TALK'); if (talk) await chat('Second message', 'AGAIN', true); await chat('Write a file', 'WRITE'); await chat('Read a file', 'READ');
    const first = requests.find(r => r.job === 'TALK');
    out.tools = ctx.get('tools')?.visible?.(talk?.ctx)?.size ?? first?.tools.length ?? 0; out.bytes = first?.bytes ?? 0;
    out.errors = logs.map(m => problem(m, found.who));
  }
  // The app must be fully there first, so this never holds up its start.
  const timer = setTimeout(() => { work().catch(e => { out.fatal = hide(e?.stack ?? e).slice(0, 600); }).finally(save); }, 0);
  ctx.effect(() => () => clearTimeout(timer));
}
