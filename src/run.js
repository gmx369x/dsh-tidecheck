// Runs one approved check and reads its result.
const MISSING = /is not recognized as an internal or external command|command not found|Python was not found|No module named pytest|no test files|No tests? (files? )?found|no tests ran|Missing script:/i;
const plain = text => text.replace(/\x1b\[[0-9;?]*[ -/]*[@-~]/g, '').replace(/\r/g, '');

export function summarize(text) {
  const t = plain(text), num = re => { const m = [...t.matchAll(re)].at(-1); return m && Number(m[1]); };
  const python = [...t.matchAll(/^Ran (\d+) tests? in .*\s+(OK|FAILED|NO TESTS RAN)\b(.*)$/gm)].at(-1);
  if (python) {
    const of = word => Number(python[3].match(new RegExp(`(?:\\(|, )${word}=(\\d+)`))?.[1] ?? 0);
    const bad = of('failures') + of('errors') + of('unexpected successes'), good = Math.max(0, python[1] - bad - of('skipped'));
    return [bad && `${bad} failed`, `${good} passed`].filter(Boolean).join(', ');
  }
  const node = /^\W* ?tests \d+/m.test(t);
  const passed = node ? num(/^\W* ?pass (\d+)/gm) : num(/(\d+) passed/g);
  const failed = node ? num(/^\W* ?fail (\d+)/gm) : num(/(\d+) failed/g);
  return [failed && `${failed} failed`, passed !== undefined && `${passed} passed`].filter(Boolean).join(', ');
}

export function signature(text) {
  return plain(text)
    .replace(/\b\d{1,2}:\d{2}(:\d{2})?(\.\d+)?\b/g, 'TIME')
    .replace(/\b\d+(\.\d+)?\s?(ms|s|sec|seconds)\b/gi, 'TIME')
    .replace(/(duration_ms:?)\s*[\d.]+/g, '$1 TIME')
    .replace(/[A-Za-z]:[\\/][^\s:'")]+|\/(?:tmp|var|home|Users)\/[^\s:'")]+/g, 'PATH')
    .replace(/\s+/g, ' ').trim().slice(-4000);
}

const shell = command => process.platform === 'win32' ? ['cmd.exe', '/d', '/s', '/c', command] : ['sh', '-c', command];

export async function runCheck(subprocess, check, { cwd, timeoutMs, signal }) {
  const started = Date.now(), timer = AbortSignal.timeout(timeoutMs);
  const stop = signal ? AbortSignal.any([signal, timer]) : timer;
  const result = (status, output = '') => ({ id: check.id, label: check.label, command: check.command, status, output, summary: summarize(output), signature: signature(output), ms: Date.now() - started });
  if (signal?.aborted) return result('stopped');
  let handle;
  try {
    // Only additions go in env: the app removes secret keys from the rest, and that must stay so.
    // CI=1 asks test tools to run once instead of watching for changes.
    const collect = { maxBytes: 200e3 };
    handle = await subprocess.spawn({ argv: shell(check.command), cwd, stdio: { stdin: 'ignore', stdout: collect, stderr: collect }, graceMs: 2000, signal: stop, env: { CI: '1', NO_COLOR: '1' } });
  } catch (error) { return result(signal?.aborted ? 'stopped' : 'missing', String(error?.message ?? error)); }
  // A program that ignores being stopped must not hold the chat.
  let late;
  const gaveUp = new Promise(r => stop.addEventListener('abort', () => { late = setTimeout(r, 5000); }, { once: true }));
  let outcome, problem;
  try { outcome = await Promise.race([handle.done, gaveUp]); } catch (error) { problem = String(error?.message ?? error); } finally { clearTimeout(late); }
  const text = part => { try { return handle.collected?.[part]?.readFrom(0).text ?? ''; } catch { return ''; } };
  const output = plain([text('stdout'), text('stderr'), problem].filter(Boolean).join('\n')).trim();
  if (signal?.aborted) return result('stopped', output);
  if (stop.aborted) return result('timeout', output);
  if (problem !== undefined) return result('missing', output);
  if (outcome?.exitCode === 0) return result(/^\W* ?tests 0$/m.test(output) || summarize(output) === '0 passed' ? 'missing' : 'passed', output); // nothing ran
  return result(outcome?.exitCode === 9009 || MISSING.test(output) && !/[1-9]\d* failed/.test(summarize(output)) ? 'missing' : 'failed', output);
}

// What the card shows: from the first real error on, not the lines before it.
export function excerpt(output, max = 6000) {
  const python = output.search(/^(FAIL|ERROR): .+\(/m);
  const at = python >= 0 ? python : output.search(/^.*(failing tests:|=+ FAILURES =+|^\s*FAIL\b|● |^failures:|Traceback \(most recent|error(\[\w+\]| TS\d+)?:)/im);
  const text = at > 0 ? output.slice(at) : output;
  return text.length <= max ? text.trim() : (at > 0 ? text.slice(0, max) : text.slice(-max)).trim();
}
