// TideCheck: connects the engine to DeepSeek Harness.
import { homedir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { makeEngine, ALLOW, DENY } from './engine.js';

export const name = 'dsh-tidecheck';
export const inject = ['subprocess'];
const WAIT = 10 * 60e3;

const reply = (res, status, value) => {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(JSON.stringify(value));
};
const WORDS = { passed: 'Passed', partly: 'Partly checked', failed: 'Failed', unverified: 'Not verified' };
const RESULT = { passed: 'passed', failed: 'failed', missing: 'could not start', timeout: 'took too long', stopped: 'stopped' };
const explain = c => [WORDS[c.state] ?? 'Not verified', c.note, c.left, ...(c.results ?? []).map(r => `${r.label}: ${r.summary || RESULT[r.status]}`)].filter(Boolean).join('\n');

export function apply(ctx, config = {}) {
  const log = text => { try { ctx.logger?.warn?.(text); } catch {} };
  const engine = makeEngine({
    dir: join(process.env.DSH_HOME || join(homedir(), '.dsh'), 'tidecheck'), config, log,
    subprocess: ctx.subprocess,
    folder: s => ctx.get('workingDirectory')?.get(s) ?? s.header.cwd,
    async ask({ agent, signal, question, detail }) {
      const service = ctx.get('userQuestions'); if (!service) return undefined;
      const late = AbortSignal.timeout(WAIT);
      const answer = await service.ask({
        agent, signal: signal ? AbortSignal.any([signal, late]) : late,
        questions: [{ id: 'tidecheck', header: 'TideCheck', question, detail, options: [{ label: ALLOW }, { label: DENY }], intent: { kind: 'approval', approve: ALLOW, reject: DENY } }],
      });
      return answer?.answers?.[0]?.selected?.[0];
    },
  });
  const { guard } = engine, models = new Map(), newest = new Map();

  ctx.on('agent/pre-step', async (event, next) => {
    models.set(event.agent?.session?.id, event.modelSelection?.model);
    return await engine.step(event) === 'pause' ? { kind: 'reject' } : next();
  });
  ctx.on('agent/turn-stopping', async event => { await engine.stopping(event); });
  ctx.on('agent/inbox/inserted', ({ agent, message }) => { void guard.run('new message', () => engine.interrupt(agent, message)); });
  ctx.on('session/event', (session, event) => {
    if (event?.type === 'assistant/message') void guard.run('usage', () => engine.used(session, event.data?.usage, models.get(session?.id)));
  });
  ctx.on('session/disposed', session => { models.delete(session?.id); newest.delete(session?.id); void guard.run('close', () => engine.forget(session)); });
  ctx.on('user-questions/request', async (request, next) => {
    let back = () => {};
    try { if (request?.agent) back = engine.waiting(request.agent); } catch {}
    try { return await next(); } finally { try { back(); } catch {} }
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
    route('cards', 'GET', (req, res) => {
      const query = new URL(req.url, 'http://local').searchParams, id = query.get('session'), turn = Number(query.get('newest'));
      if (id && Number.isInteger(turn) && turn > 0 && scope.agents.get(id)) newest.set(id, turn);
      reply(res, 200, id ? engine.cards(id) : {});
    });
    route('act', 'POST', async (req, res) => {
      if (!req.headers['content-type']?.startsWith('application/json')) return reply(res, 415, { error: 'JSON is required' });
      let text = '';
      for await (const part of req) { text += part; if (text.length > 4096) return reply(res, 413, { error: 'Too long' }); }
      let body; try { body = JSON.parse(text); } catch { return reply(res, 400, { error: 'Invalid JSON' }); }
      const { session, turn, action } = body ?? {};
      if (typeof session !== 'string' || !Number.isInteger(turn)) return reply(res, 400, { error: 'Unknown chat' });
      if (action === 'accept') { engine.accept(session, turn); return reply(res, 200, { ok: true }); }
      const agent = scope.agents.get(session);
      if (!agent) return reply(res, 409, { error: 'Open this chat first, then try again.' });
      if (agent.status === 'running') return reply(res, 409, { error: 'DeepSeek is still working.' });
      if (action === 'run') { void engine.checkNow(agent, { turn }); return reply(res, 200, { ok: true }); }
      if (action === 'continue') {
        agent.followup({ id: randomUUID(), role: 'user', content: [{ type: 'text', text: 'Continue' }], source: { kind: 'user' } });
        return reply(res, 200, { ok: true });
      }
      reply(res, 400, { error: 'Unknown action' });
    });
  });
}
