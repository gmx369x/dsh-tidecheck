// What happened to the app and its plugins: faults, changes between starts, the last good start.
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const WEEK = 7 * 24 * 3600e3, FAULTS = 60, CHANGES = 60;
const SECRET = /key|token|secret|passw|cookie|credential|authorization/i;
const list = v => Array.isArray(v) ? v : [];

export const hide = text => String(text ?? '')
  .replace(/\b(sk|ghp|gho|xox[a-z]|npm|pat)[-_][A-Za-z0-9_-]{8,}/g, '[hidden]')
  .replace(/\b(bearer|basic)\s+[A-Za-z0-9._~+/=-]{8,}/gi, '$1 [hidden]')
  .replace(/([\w-]*(?:key|token|secret|password|cookie)["']?\s*[:=]\s*["']?)[^\s"',;&]+/gi, '$1[hidden]')
  .replace(/\x1b\[[0-9;]*m/g, '');
export const isSecret = name => SECRET.test(name);

// A fingerprint for each settings block, so a change can be named without keeping any value.
export function settingsOf(yaml) {
  const out = {};
  for (const block of String(yaml ?? '').replace(/\r/g, '').split(/^(?=- )/m)) {
    const id = block.match(/^- id:\s*["']?([^"'\s#]+)/)?.[1]; if (!id) continue;
    out[id] = createHash('sha256').update((out[id] ?? '') + block.trim()).digest('hex').slice(0, 16);
  }
  return out;
}

export function owner({ entry, stack, plugins }) {
  const own = name => plugins.find(p => name === p || name?.startsWith(p + '/'));
  const direct = own(entry); if (direct) return direct;
  for (const [, name] of String(stack ?? '').replaceAll('\\', '/').matchAll(/node_modules\/((?:@[^/\s]+\/)?[^/\s:)]+)/g)) if (own(name)) return own(name);
  return undefined;
}

export function compare(old, now) {
  if (!old) return [];
  const out = [], a = old.plugins ?? {}, b = now.plugins ?? {};
  if (old.app !== now.app) out.push(`DeepSeek Harness changed from ${old.app} to ${now.app}`);
  for (const n of Object.keys(b)) if (a[n] && a[n] !== b[n]) out.push(`${n} changed from ${a[n]} to ${b[n]}`);
  for (const n of Object.keys(b)) if (!a[n]) out.push(`${n} ${b[n]} was added`);
  for (const n of Object.keys(a)) if (!b[n]) out.push(`${n} was removed`);
  const x = old.settings ?? {}, y = now.settings ?? {};
  for (const n of new Set([...Object.keys(x), ...Object.keys(y)])) if (x[n] !== y[n]) out.push(`The setting ${n} was changed`);
  return out;
}

export function makeHealth({ dir, now = Date.now }) {
  const file = join(dir, 'health.json');
  let data; try { data = JSON.parse(readFileSync(file, 'utf8')); } catch {}
  if (!data || typeof data !== 'object' || Array.isArray(data)) data = {};
  data = { faults: list(data.faults), changes: list(data.changes), starts: list(data.starts), last: data.last, good: data.good };
  let timer, current;
  const flush = () => {
    clearTimeout(timer); timer = undefined;
    mkdirSync(dir, { recursive: true }); writeFileSync(file + '.tmp', JSON.stringify(data)); renameSync(file + '.tmp', file);
  };
  // Many faults at once are written once.
  const later = () => { if (!timer) { timer = setTimeout(() => { try { flush(); } catch {} }, 2000); timer.unref?.(); } };
  const tidy = () => { data.faults = data.faults.filter(f => now() - f.at < WEEK); };
  return {
    flush,
    fault({ plugin, text }) {
      const line = hide(text).split('\n').map(s => s.trim()).find(Boolean)?.slice(0, 300) || 'Unknown problem', same = line.replace(/\d+/g, '#');
      const old = data.faults.find(f => f.plugin === plugin && f.same === same);
      if (old) { old.count++; old.at = now(); old.text = line; }
      else { tidy(); data.faults.unshift({ plugin, text: line, same, count: 1, first: now(), at: now() }); data.faults.length = Math.min(data.faults.length, FAULTS); }
      later();
    },
    started(state) {
      const { failed, startMs, tools, boot, ...kept } = state;
      if (boot && Number.isFinite(startMs)) data.starts = [...data.starts, { at: now(), ms: startMs }].slice(-12);
      const texts = compare(data.last, kept);
      data.changes = [...texts.map(text => ({ at: now(), text })), ...data.changes].slice(0, CHANGES);
      // A new version may have solved its old problems.
      if (data.last) data.faults = data.faults.filter(f => data.last.plugins?.[f.plugin] === kept.plugins?.[f.plugin]);
      data.last = kept; current = state;
      if (!failed.length) data.good = { at: now(), ...kept };
      flush();
    },
    view() {
      tidy();
      return { ...current, faults: [...data.faults].sort((a, b) => b.at - a.at).map(({ same, ...f }) => f), changes: data.changes, starts: data.starts, good: data.good?.at, sinceGood: current?.failed.length ? compare(data.good, data.last) : [] };
    },
  };
}
