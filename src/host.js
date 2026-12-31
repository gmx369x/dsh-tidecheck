// TideCheck: connects the engine to DeepSeek Harness.
import { homedir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { makeEngine, ALLOW, DENY } from './engine.js';
import { sendOnce } from './second.js';
import { makeGuard } from './guard.js';
import { makeWatchdog } from './watchdog.js';
import { goalTool, TOOL } from './goals.js';
import { SETS, hiddenIn, makeFocus, words } from './focus.js';

export const name = 'dsh-tidecheck';
export const inject = ['subprocess'];
const WAIT = 10 * 60e3;
const RESUME = 'Continue the task that was interrupted. The app closed while you were working, so the last step may or may not have finished. First look at the current state of the files. Do not repeat a command that changes something before you have checked that it is still needed.';

const reply = (res, status, value) => {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(JSON.stringify(value));
};
const WORDS = { passed: 'Passed', partly: 'Partly checked', failed: 'Failed', unverified: 'Not verified' };
const RESULT = { passed: 'passed', failed: 'failed', missing: 'could not start', timeout: 'took too long', stopped: 'stopped' };
const explain = c => [WORDS[c.state] ?? 'Not verified', c.note, c.left, ...(c.results ?? []).map(r => `${r.label}: ${r.summary || RESULT[r.status]}`)].filter(Boolean).join('\n');

export function apply(ctx, config = {}) {
  const log = text => { try { ctx.logger?.warn?.(text); } catch {} };
  const dir = join(process.env.DSH_HOME || join(homedir(), '.dsh'), 'tidecheck');
  const models = new Map(); // which model each chat uses
  const engine = makeEngine({
    dir, config, log,
    subprocess: ctx.subprocess,
    folder: s => ctx.get('workingDirectory')?.get(s) ?? s.header.cwd,
    async ask({ agent, signal, question, detail, options = [ALLOW, DENY], questions }) {
      const service = ctx.get('userQuestions'); if (!service) return undefined;
      const late = AbortSignal.timeout(WAIT);
      const answer = await service.ask({
        agent, signal: signal ? AbortSignal.any([signal, late]) : late,
        questions: questions ? questions.map((q, i) => ({ id: `tidecheck-${i}`, header: 'TideCheck', question: q.question, detail: q.detail, options: q.options.map(label => ({ label })) })) : [{ id: 'tidecheck', header: 'TideCheck', question, detail, options: options.map(label => ({ label })), ...(options.length === 2 && options[0] === ALLOW ? { intent: { kind: 'approval', approve: ALLOW, reject: DENY } } : {}) }],
      });
      return questions ? questions.map((_, i) => answer?.answers?.[i]?.selected?.[0]) : answer?.answers?.[0]?.selected?.[0];
    },
    // A separate request with the model of this chat. It carries no chat id, so it is not part of the chat or its log.
    async think({ session, system, text, effort, signal }) {
      const llm = ctx.get('llm'), route = models.get(session?.id); if (!llm || !route?.provider || !route.model) return undefined;
      return sendOnce(llm, { provider: route.provider, model: route.model, system, text, effort, signal }, log);
    },
  });
  // Checks, health, and points with tool sets have their own guards, so a fault in one never switches off the others.
  const extra = makeGuard({ log }), care = makeGuard({ log }), watch = makeWatchdog(ctx, { dir, guard: care, log });
  const { guard } = engine, newest = new Map();

  ctx.on('agent/pre-step', async (event, next) => {
    models.set(event.agent?.session?.id, event.modelSelection);
    if (event.step === 1) void care.run('tools', () => { const n = ctx.get('tools')?.visible?.(event.agent.ctx)?.size; if (n) watch.tools(n); });
    return await engine.step(event) === 'pause' ? { kind: 'reject' } : next();
  });
  ctx.effect(() => { engine.beat(); const t = setInterval(() => void guard.run('beat', () => engine.beat()), 15e3); t.unref?.(); return () => clearInterval(t); });
  ctx.on('agent/turn-stopping', async event => { await engine.stopping(event); });
  ctx.on('agent/inbox/inserted', ({ agent, message }) => { void guard.run('new message', () => engine.interrupt(agent, message)); });
  ctx.on('session/event', (session, event) => {
    if (/^(turn|tool)\//.test(event?.type)) void care.run('open work', () => watch.event(session, event));
    // The app takes no new message while it is still recording this event, so the reminder waits until that is done.
    if (/^tool\/(call|ptc-dispatch)$/.test(event?.type) && event.data?.name === 'write' && pointsOn && !own(session)) void extra.run('reminder', async () => { await null; engine.wrote(session, event.data.name, event.data.arguments); });
    if (event?.type === 'turn/end') void guard.run('rest', () => engine.ended(session));
    if (event?.type === 'assistant/message') void guard.run('usage', () => engine.used(session, event.data?.usage, models.get(session?.id)?.model));
  });
  ctx.on('session/disposed', session => { models.delete(session?.id); newest.delete(session?.id); void guard.run('close', () => engine.forget(session)); });
  ctx.on('user-questions/request', async (request, next) => {
    let back = () => {};
    try { if (request?.agent) back = engine.waiting(request.agent); } catch {}
    try { return await next(); } finally { try { back(); } catch {} }
  });

  // Points and tool sets. Without the tools service the rest still works.
  const helper = s => s?.header?.origin === 'subagent' || s?.header?.delegationDepth > 0;
  // Deep PTC has a task card of its own.
  const own = s => { let mode; try { mode = ctx.get('sessionProjections')?.getProjections(s, ['agentPreset'])?.values?.agentPreset; } catch {} return /^deep-?ptc/i.test(String(mode ?? s?.header?.agentPreset ?? '')); };
  let all = () => [], view, choose, pointsOn = false;
  ctx.inject(['tools'], scope => {
    all = () => scope.tools.getAll(); scope.effect(() => () => { all = () => []; });
    const focus = makeFocus({ dir, hide(agent, set) {
      const deny = hiddenIn(set, all().map(t => t.name)); if (!deny.length) return;
      agent.ctx.tools.restrict({ deny });
      agent.ctx.systemPrompt?.section?.({ name: 'tidecheck:tools', order: 9000, interpolate: false, text: `The user chose "${SETS[set].label}" for this chat, so tools for these are not available: ${words(set)}. If the task needs one, say so and suggest a new chat with "${SETS.all.label}".` });
    } });
    if (config.points !== false) { pointsOn = true; scope.effect(() => () => { pointsOn = false; }); }
    if (config.points !== false) scope.effect(() => scope.tools.register(goalTool({ set: (agent, points) => extra.run('points', () => own(agent?.session) ? undefined : engine.points(agent, points)) })), 'tidecheck: points');
    const without = new WeakSet(), noPoints = agent => { if (config.points === false || without.has(agent)) return; without.add(agent); agent.ctx.tools.restrict({ deny: [TOOL] }); };
    scope.on('agent/created', ({ agent }) => { void extra.run('chat opened', () => {
      if (helper(agent.session)) noPoints(agent); else focus.opened(agent.session.id, agent);
    }); }, { global: true });
    // The mode and the set are fixed with the first message, before DeepSeek reads its tools.
    scope.on('agent/inbox/inserted', ({ agent, message }) => { void extra.run('tool set', () => {
      if (message?.source?.kind !== 'user' || helper(agent.session)) return;
      if (own(agent.session)) noPoints(agent);
      if (!agent.session.surface?.nodes?.length) focus.first(agent.session.id, agent);
    }); });
    view = id => {
      const list = all().map(t => ({ name: t.name, size: JSON.stringify([t.name, t.description, t.parameters]).length }));
      return { ...focus.view(id), total: list.length, tokens: Math.round(list.reduce((n, t) => n + t.size, 0) / 400) * 100, sets: Object.entries(SETS).map(([key, s]) => { const gone = new Set(hiddenIn(key, list.map(t => t.name))); return { id: key, label: s.label, hides: s.hides.length ? words(key) : '', count: gone.size, tokens: Math.round(list.filter(t => gone.has(t.name)).reduce((n, t) => n + t.size, 0) / 400) * 100 }; }) };
    };
    choose = ({ session, set, standard }) => standard ? focus.standard(standard) : typeof session === 'string' && focus.choose(session, set);
    scope.effect(() => () => { view = choose = undefined; });
  });
  // These parts exist only where the app has a screen.
  ctx.inject(['commands'], scope => {
    scope.effect(() => scope.commands.register({
      name: 'check', description: 'Run this project\'s checks now (TideCheck)',
      async handler({ agent }) {
        if (agent.status === 'running') return { kind: 'error', text: 'DeepSeek is still working. TideCheck checks by itself when it finishes.' };
        const card = await engine.checkNow(agent, { newest: newest.get(agent.session.id) });
        return { kind: 'success', text: card.state === 'busy' ? 'The checks are already running.' : explain(card) };
      },
    }), 'tidecheck: command');
  });
  ctx.inject(['webServer', 'agents'], scope => {
    const route = (path, method, handler) => scope.effect(() => scope.webServer.register({
      kind: 'exact', path: `/${name}/${path}`, auth: 'required',
      async handler(req, res, peer) {
        try {
          if (peer?.principal?.kind !== 'owner') return reply(res, 403, { error: 'Not allowed' });
          if (req.method !== method) return reply(res, 405, { error: `Use ${method}` });
          await handler(req, res);
        } catch (error) { log(`TideCheck page request: ${error?.message ?? error}`); if (!res.headersSent) reply(res, 500, { error: 'TideCheck had a problem' }); }
      },
    }), `tidecheck: ${path}`);
    route('cards', 'GET', async (req, res) => {
      const query = new URL(req.url, 'http://local').searchParams, id = query.get('session'), turn = Number(query.get('newest'));
      if (id && Number.isInteger(turn) && turn > 0 && scope.agents.get(id)) newest.set(id, turn);
      if (!id) return reply(res, 200, {});
      const cards = { ...engine.cards(id) }, cut = await care.run('interrupted', () => watch.cut(id));
      if (cut && scope.agents.get(id)?.status !== 'running') cards[cut.turn] = { state: 'interrupted', at: cut.at, left: cut.last && `Last finished step: ${cut.last}` };
      reply(res, 200, cards);
    });
    const json = async (req, res) => {
      if (!req.headers['content-type']?.startsWith('application/json')) return void reply(res, 415, { error: 'JSON is required' });
      let text = '';
      for await (const part of req) { text += part; if (text.length > 8192) return void reply(res, 413, { error: 'Too long' }); }
      try { return JSON.parse(text) ?? {}; } catch { return void reply(res, 400, { error: 'Invalid JSON' }); }
    };
    route('health', 'GET', async (req, res) => reply(res, 200, { ...await watch.health(), rehearsal: watch.rehearsal(), always: engine.always() }));
    route('rehearsal', 'GET', (req, res) => reply(res, 200, watch.rehearsal()));
    route('rehearse', 'POST', async (req, res) => {
      const body = await json(req, res); if (!body) return;
      if (body.action === 'stop') { void watch.stop(); return reply(res, 200, { ok: true }); }
      const error = watch.start({ spec: body.spec, plugin: body.plugin });
      reply(res, error ? 409 : 200, error ? { error } : { ok: true });
    });
    route('ask-again', 'POST', async (req, res) => {
      const body = await json(req, res); if (!body) return;
      if (typeof body.folder !== 'string' || !engine.always().some(v => v.folder === body.folder)) return reply(res, 409, { error: 'This folder is no longer in the list.' });
      engine.askAgain(body.folder); reply(res, 200, { ok: true });
    });
    route('points', 'GET', (req, res) => {
      const id = new URL(req.url, 'http://local').searchParams.get('session'), found = id ? engine.pointsOf(id) : undefined;
      reply(res, 200, { running: scope.agents.get(id)?.status === 'running', points: found?.points ?? [], edited: !!found?.edited, used: id ? engine.usageOf(id) : undefined });
    });
    route('focus', 'GET', (req, res) => reply(res, 200, view?.(new URL(req.url, 'http://local').searchParams.get('session')) ?? {}));
    route('choose', 'POST', async (req, res) => {
      const body = await json(req, res); if (!body) return;
      choose?.(body) ? reply(res, 200, { ok: true }) : reply(res, 409, { error: 'The tools of a chat are fixed after its first message. Start a new chat to change them.' });
    });
    route('act', 'POST', async (req, res) => {
      const body = await json(req, res); if (!body) return;
      const { session, turn, action } = body;
      if (action === 'points' && typeof session === 'string') {
        const text = Array.isArray(body.points) ? engine.edit(session, body.points) : undefined; if (!text) return reply(res, 409, { error: 'These points are gone. A new task has started.' });
        const agent = scope.agents.get(session);
        if (agent?.status === 'running') agent.steer({ id: randomUUID(), role: 'user', content: [{ type: 'text', text }], source: { kind: 'plugin:dsh-tidecheck' } });
        return reply(res, 200, { ok: true });
      }
      if (typeof session !== 'string' || !Number.isInteger(turn)) return reply(res, 400, { error: 'Unknown chat' });
      if (action === 'accept') { engine.accept(session, turn); return reply(res, 200, { ok: true }); }
      const agent = scope.agents.get(session);
      if (!agent) return reply(res, 409, { error: 'Open this chat first, then try again.' });
      if (agent.status === 'running') return reply(res, 409, { error: 'DeepSeek is still working.' });
      if (action === 'run') { void engine.checkNow(agent, { turn }); return reply(res, 200, { ok: true }); }
      if (action === 'continue') {
        engine.resume(agent.session);
        agent.followup({ id: randomUUID(), role: 'user', content: [{ type: 'text', text: await care.run('interrupted', () => watch.cut(session)) ? RESUME : 'Continue' }], source: { kind: 'user' } });
        return reply(res, 200, { ok: true });
      }
      reply(res, 400, { error: 'Unknown action' });
    });
  });
}
