// The rules of TideCheck, apart from the app itself, so they can be tested alone.
import { randomUUID } from 'node:crypto';
import { makeGuard } from './guard.js';
import { snapshot, diff, isCode } from './watch.js';
import { findChecks } from './checks.js';
import { runCheck, excerpt } from './run.js';
import { weakened } from './protect.js';
import { spend, newTask, overLimit } from './limits.js';
import { decide } from './decide.js';
import { makeStore } from './store.js';
import { join } from 'node:path';

export const ALLOW = 'Allow and run', DENY = 'Not now', SOURCE = 'plugin:dsh-tidecheck';
const EACH = 3 * 60e3, TOTAL = 5 * 60e3, SAME = JSON.stringify;
const OFF = 'TideCheck had three problems, so it switched itself off for a day. Your chats are not affected.';
const positive = (value, standard) => Number.isFinite(value) && value > 0 ? value : standard;

export function makeEngine({ dir, config = {}, now = Date.now, log = () => {}, ask, subprocess, folder = s => s.header.cwd }) {
  const limits = { minutes: positive(config.minutes, 30), steps: positive(config.steps, 150), dollars: positive(config.dollars, 0.1), dollarsPro: positive(config.dollarsPro, 0.5) };
  const maxFixes = Number.isInteger(config.fixes) && config.fixes >= 0 ? Math.min(config.fixes, 5) : 2;
  const guard = makeGuard({ now, log }), store = makeStore(dir), chats = new Map();
  let queue = Promise.resolve(), told = false;

  // Only the main chat, never helpers that it starts.
  const mine = s => s?.header?.cwd && s.header.origin !== 'subagent' && !(s.header.delegationDepth > 0);
  const chat = s => { let c = chats.get(s.id); if (!c) chats.set(s.id, c = { task: undefined, denied: new Set() }); return c; };
  const save = (s, turn, card) => { if (turn !== undefined) store.card(s.id, turn, { ...card, at: now() }); return card; };

  async function permission(agent, c, root, checks, where, signal, again) {
    const fresh = checks.filter(k => !store.approved(root, k));
    if (!fresh.length) return true;
    if (!again && fresh.some(k => c.denied.has(k.fingerprint))) return false;
    const back = waiting(agent);
    let answer;
    try {
      answer = await ask({
        agent, signal,
        question: 'May TideCheck run this project\'s own checks?',
        detail: [`Folder: ${root}`, '', ...checks.map(k => `- **${k.kind}:** \`${k.command}\`${k.folder ? ` in the folder \`${k.folder.replaceAll('`', "'")}\`` : ''}${k.detail === k.command ? '' : `, which runs \`${k.detail.replaceAll('`', "'").slice(0, 300)}\``}`), '',
          'These are ordinary programs. They can do anything you can do on this PC, so allow them only for a project you trust.',
          'TideCheck asks again if a command or the script behind it changes.'].join('\n'),
      });
    } catch { answer = undefined; } finally { back(); }
    if (answer === ALLOW) {
      // Approve only what was shown: the files may have changed while the question was open.
      const current = await findChecks(root, where);
      if (!checks.every(k => current.some(n => n.id === k.id && n.fingerprint === k.fingerprint))) return false;
      store.approve(root, checks); return true;
    }
    if (answer === DENY) for (const k of fresh) c.denied.add(k.fingerprint);
    return false;
  }

  async function runAll(root, checks, signal) {
    const results = [], stop = Date.now() + TOTAL;
    for (const k of checks) {
      const left = stop - Date.now();
      results.push(left <= 0 ? { id: k.id, label: k.label, command: k.command, status: 'timeout', output: '', summary: '', signature: '', ms: 0 }
        : await runCheck(subprocess, k, { cwd: join(root, k.folder), timeoutMs: Math.min(EACH, left), signal }));
      if (signal.aborted) break;
    }
    return results;
  }
  // One check at a time on this PC, also with several chats open.
  function inLine(fn, signal) {
    const mineNow = queue.then(() => signal.aborted ? [] : fn());
    queue = mineNow.catch(() => {});
    return mineNow;
  }

  async function check(agent, turn, { signal, now: asked = false, weak = [], touched }) {
    const s = agent.session, c = chat(s), root = folder(s), old = asked ? store.cards(s.id)[turn] : undefined;
    if (asked) {
      // Running again must not make weakened tests disappear. Look afresh for the current task, else keep what the card said.
      weak = old?.weak ?? [];
      if (turn === c.turn && c.task?.tests && c.task.root === root) { const n = await snapshot(root); if (n.complete) weak = weakened(c.task.tests, n.tests); }
    }
    const accepted = !!old?.accepted && SAME(old.weak) === SAME(weak) || undefined;
    // Running the checks on a paused task does not end the pause.
    const paused = old?.paused ?? (old?.state === 'paused' ? old.note : undefined), put = card => save(s, turn, { ...card, paused, folders, left });
    // Folders that this task already checked stay in, so a failure there cannot disappear behind a change elsewhere.
    const where = { touched, folders: [...new Set([...(old?.folders ?? []), ...(c.task?.folders ?? [])])] };
    let folders = where.folders, left;
    const own = c.running = new AbortController(), stop = signal ? AbortSignal.any([signal, own.signal]) : own.signal;
    try {
      const checks = await findChecks(root, where);
      if (!checks.length) return put({ state: 'unverified', note: touched ? 'TideCheck found no checks for the files that changed.' : 'This project has no checks that TideCheck can run.', results: [], weak });
      folders = [...new Set(checks.map(k => k.folder).filter(Boolean))]; if (c.task) c.task.folders = folders;
      if (checks.more) left = `${checks.more} more ${checks.more === 1 ? 'folder' : 'folders'} with checks ${checks.more === 1 ? 'was' : 'were'} not run, because TideCheck runs five at most.`;
      put({ state: 'asking', results: [], weak });
      if (!await permission(agent, c, root, checks, where, stop, asked)) {
        return put({ state: 'unverified', note: stop.aborted ? 'The checks were stopped before they started.' : 'Nobody allowed the checks, so nothing was run. Type /check to be asked again.', results: [], weak });
      }
      put({ state: 'checking', results: [], weak });
      const before = c.task?.before ?? store.last(root); if (c.task) c.task.before ??= before;
      const results = await inLine(() => runAll(root, checks, stop), stop);
      const brief = r => ({ ...r, signature: undefined, output: r.status === 'passed' ? '' : excerpt(r.output) });
      if (stop.aborted) return put({ state: 'unverified', note: 'The checks were stopped before they finished.', results: results.map(brief), weak });
      for (const r of results) if (r.status === 'failed' && !c.task?.rounds && store.same(before[r.id], r)) r.older = true;
      store.remember(root, results);
      const rounds = c.task?.rounds ?? 0, d = decide({ results, left: !!left, weak: accepted ? [] : weak, rounds, maxFixes: asked ? 0 : maxFixes, lastSignature: c.task?.signature });
      return { ...put({ state: d.state, results: results.map(brief), weak, accepted, fixes: old?.fixes ?? rounds, maxFixes }), steer: d.steer, signature: d.signature };
    } finally { if (c.running === own) c.running = undefined; }
  }

  // Measures how long the user takes to answer, so it does not count as working time.
  function waiting(agent) {
    const task = agent?.session && chats.get(agent.session.id)?.task, from = now();
    if (!task) return () => {};
    if (task.asking) { task.asking++; } else { task.asking = 1; task.askedAt = from; }
    return () => { if (--task.asking === 0) task.waited += now() - task.askedAt; };
  }

  return {
    guard, waiting, limits,
    cards: id => store.cards(id),
    // Before each step. 'pause' means: do not start this step.
    step: ({ agent, turn, step, messages }) => guard.run('step', async () => {
      const s = agent.session; if (!mine(s)) return;
      const c = chat(s); c.turn = turn;
      if (step === 1) store.dropFrom(s.id, turn);
      const fresh = !c.task || step === 1 && messages.some(m => m.source?.kind === 'user');
      if (fresh) c.task = newTask(now());
      const over = overLimit(c.task, limits, now());
      if (over) {
        save(s, turn, { state: 'paused', note: `${over.text} TideCheck paused it so it cannot run away. No work was deleted.`, results: [], weak: [] });
        return 'pause';
      }
      c.task.steps++;
      if (step === 1 || !c.seen) {
        // A very large folder is not read again for ten minutes.
        const root = folder(s);
        if (c.large?.root === root && now() - c.large.at < 600e3) { c.seen = undefined; return; }
        c.seen = await snapshot(root); c.seen.root = root;
        if (!c.seen.complete) { c.large = { root, at: now() }; c.seen = undefined; return; }
        if (fresh || !c.task.tests || c.task.root !== root) { c.task.tests = c.seen.tests; c.task.root = root; }
      }
    }),
    // When DeepSeek says it is done.
    async stopping({ agent, turn, signal }) {
      if (!guard.off()) told = false; else if (told) return; // switched off, and already said so
      let ok = false;
      await guard.run('finish check', async () => {
        const s = agent.session; if (!mine(s)) { ok = true; return; }
        if (agent.inbox?.nextStep?.length) { ok = true; return; } // another plugin continues this turn; we are called again
        const c = chat(s), task = c.task, root = folder(s);
        if (!task || !c.seen || c.seen.root !== root) { ok = true; return; }
        const current = await snapshot(root); current.root = root;
        if (!current.complete) { ok = true; return; }
        const d = diff(c.seen, current), touched = [...d.added, ...d.changed, ...d.removed].filter(isCode);
        if (!touched.length) {
          // DeepSeek was asked for a fix and changed nothing: the failure stands.
          if (task.fixing) { task.fixing = false; save(s, turn, { ...store.cards(s.id)[task.cardTurn], state: 'failed' }); }
          ok = true; return;
        }
        const result = await check(agent, turn, { signal, touched, weak: weakened(task.tests ?? new Map(), current.tests) });
        ok = true;
        if (signal?.aborted || result.note) { task.fixing = false; return; }
        const after = await snapshot(root); if (after.complete) { after.root = root; c.seen = after; }
        if (result.steer && !agent.inbox?.nextStep?.some(m => m.source?.kind === 'user')) {
          task.rounds = (task.rounds ?? 0) + 1; task.signature = result.signature; task.fixing = true; task.cardTurn = turn;
          save(s, turn, { ...result, steer: undefined, signature: undefined, fixes: task.rounds });
          agent.steer({ id: randomUUID(), role: 'user', content: [{ type: 'text', text: result.steer }], source: { kind: SOURCE } });
          return;
        }
        task.fixing = false;
        if (result.state === 'passed' || result.state === 'partly') { task.rounds = 0; task.signature = undefined; }
      });
      // Our own fault: the chat ends normally and the card tells the truth.
      if (!ok) try { if (mine(agent.session)) save(agent.session, turn, { state: 'unverified', note: guard.off() ? OFF : 'TideCheck had a problem, so nothing was checked. Your chat is not affected.', results: [], weak: [] }); told = guard.off(); } catch {}
    },
    // The user wrote something: they come first.
    interrupt: (agent, message) => { if (message?.source?.kind === 'user') chats.get(agent?.session?.id)?.running?.abort(); },
    used: (session, usage, model) => {
      const task = chats.get(session?.id)?.task; if (!task || !usage) return;
      spend(task, { input: usage.inputTokens, cached: usage.cacheReadTokens, output: usage.outputTokens }, model, new Date(now()), limits);
    },
    // `newest` is the turn on screen, for a chat that was opened again after a restart.
    checkNow: (agent, { turn, newest, signal } = {}) => guard.run('check now', async () => {
      if (chat(agent.session).running) return { state: 'busy' };
      return check(agent, turn ?? chat(agent.session).turn ?? newest, { signal, now: true });
    }, { state: 'unverified', note: 'TideCheck had a problem, so nothing was checked.', results: [], weak: [] }),
    accept(id, turn) {
      const card = store.cards(id)[turn];
      if (card?.state !== 'partly' || !card.weak?.length) return card;
      const all = !card.left && card.results.length > 0 && card.results.every(r => r.status === 'passed');
      const next = { ...card, accepted: true, state: all ? 'passed' : 'partly' };
      store.card(id, turn, next); return next;
    },
    forget: session => { chats.get(session?.id)?.running?.abort(); chats.delete(session?.id); },
  };
}
