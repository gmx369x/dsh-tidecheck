// The stability half of TideCheck: the health record and the rehearsal, connected to the app.
import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { makeHealth, settingsOf } from './health.js';
import { look, problem } from './probe.js';
import { describe, makeWork } from './work.js';
import { STEPS, goodSpec, makeRehearsal, newest, tidyUp } from './rehearse.js';

export const RUN = randomUUID();
// These show in the log without anything being wrong with a plugin.
const NOISE = /aborted|AbortError|ECONNRESET|socket hang up/i;

export function makeWatchdog(ctx, { dir, guard, log, profileDir = () => ctx.get('profileContext')?.dir }) {
  const health = makeHealth({ dir }), work = makeWork({ dir, run: RUN });
  let who = () => undefined, early = [], rehearsal, ready = false, problemsNow = [], startMs, tools, manager;
  const calls = new Map();
  const note = m => { const p = problem(m, who); if (p.plugin && p.plugin !== 'dsh-tidecheck' && !NOISE.test(p.text)) health.fault(p); };

  ctx.effect(() => ctx.logger.exporter({ levels: { default: 0 }, export(m) {
    try { if (ready) note(m); else if (early.length < 200) early.push(m); } catch {}
  } }) ?? (() => {}));

  const settings = () => { try { return settingsOf(readFileSync(join(profileDir(), 'cordis.patch.yml'), 'utf8')); } catch { return {}; } };
  const atEnd = () => { try { return [...new Set((ctx.events?._hooks?.['agent/turn-stopping'] ?? []).map(h => who(h.ctx?.fiber?.entry?.options?.name)).filter(Boolean))]; } catch { return []; } };

  ctx.inject(['loader', 'pluginManager'], scope => {
    // A plugin that never finishes loading must not hide the rest, so there is a time limit.
    manager = scope; scope.effect(() => () => { manager = undefined; });
    let timer; const wait = new Promise(r => { timer = setTimeout(r, 90e3); });
    scope.effect(() => () => clearTimeout(timer));
    void guard.run('health at start', async () => {
      await Promise.race([scope.loader.await().catch(() => {}), wait]);
      startMs = Math.round(performance.now()); const found = await look(scope); who = found.who; ready = true;
      for (const m of early) note(m); early = [];
      problemsNow = found.failed;
      health.started({ app: found.app, plugins: found.plugins, settings: settings(), failed: found.failed, startMs, tools, boot: true });
      if (!process.env.TIDECHECK_REHEARSAL) await tidyUp();
    });
    // Plugins can be changed while the app runs. That is a new state, but not a new start time.
    let again;
    scope.on('plugin-manager/operation', op => {
      if (op?.phase === 'started') return;
      if (op?.errorCode && op.target) health.fault({ plugin: op.target, text: `A change of this plugin failed (${op.errorCode}).` });
      clearTimeout(again); again = setTimeout(() => void guard.run('health after a change', async () => {
        if (!ready) return; const found = await look(scope); who = found.who; problemsNow = found.failed;
        health.started({ startMs, tools, app: found.app, plugins: found.plugins, settings: settings(), failed: found.failed });
      }), 4000);
    });
    scope.effect(() => () => { clearTimeout(again); try { health.flush(); } catch {} });
  });

  const rehearse = () => rehearsal ??= makeRehearsal({ subprocess: ctx.subprocess, profile: profileDir(), dir, log });
  ctx.effect(() => () => { void rehearsal?.stop(); });

  return {
    cut: session => work.cut(session),
    tools: n => { tools = n; },
    event(session, { type, data }) {
      const id = session?.id; if (!id || !data) return;
      if (type === 'turn/start') work.open(id, data.turn);
      else if (type === 'turn/end') { work.close(id); calls.delete(id); }
      else if (type === 'tool/call') { if (!calls.has(id)) calls.set(id, new Map()); calls.get(id).set(data.callId, describe(data.name, data.arguments)); }
      else if (type === 'tool/result') { const text = calls.get(id)?.get(data.message?.toolCallId); if (text) { calls.get(id).delete(data.message.toolCallId); work.step(id, text); } }
      else if (type === 'tool/ptc-dispatch' && data.name) work.step(id, describe(data.name, data.arguments));
    },
    async health() {
      if (manager && ready) await guard.run('health page', async () => { problemsNow = (await look(manager)).failed; });
      const v = health.view();
      return { ready, app: v.app, startMs, tools, good: v.good, plugins: v.plugins ?? {}, failed: problemsNow, faults: v.faults, changes: v.changes, starts: v.starts, sinceGood: v.sinceGood, atEnd: atEnd(), resting: guard.off() ? guard.last() ?? 'unknown' : undefined, canRehearse: !!profileDir() && process.platform === 'win32' };
    },
    rehearsal: () => ({ steps: STEPS, ...(rehearsal?.state() ?? { step: -1 }) }),
    start({ spec, plugin }) {
      if (plugin !== undefined) {
        const found = newest(plugin, JSON.parse(readFileSync(join(profileDir(), 'package.json'), 'utf8')).dependencies ?? {}); if (found.error) return found.error;
        spec = found.spec;
      }
      spec = typeof spec === 'string' ? spec.trim() : '';
      if (!goodSpec(spec)) return 'Type a plugin name, such as dsh-context, or a link that starts with https://.';
      return rehearse().start(spec) ? undefined : 'A rehearsal is already running.';
    },
    stop: () => rehearsal?.stop(),
  };
}
