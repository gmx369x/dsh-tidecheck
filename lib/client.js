// TideCheck result card. Plain text only: program output is never treated as HTML.
window.__ModuleLoader__.load({ id: 'dsh-tidecheck', factory(require) {
const React = require('react'), h = React.createElement;
const CSS = `
.tidecheck{--tc:var(--dsw-alias-label-secondary,#64748b);margin:10px 0 4px;border:1px solid var(--dsw-alias-border-l2,rgba(127,127,127,.25));border-radius:12px;background:var(--dsw-alias-bg-layer-1,transparent);color:var(--dsw-alias-label-primary,inherit);font-size:13px;line-height:1.5;overflow:hidden}
.tidecheck[data-tone=good]{--tc:var(--dsw-alias-state-success-primary,#15803d)}
.tidecheck[data-tone=bad]{--tc:var(--dsw-alias-state-error-primary,#dc2626)}
.tidecheck[data-tone=warn]{--tc:var(--dsw-alias-state-warn-primary,#b45309)}
.tidecheck[data-tone=busy]{--tc:var(--dsw-alias-state-business-primary,#2563eb)}
.tidecheck>*+*{border-top:1px solid var(--dsw-alias-border-l1,rgba(127,127,127,.15))}
.tidecheck-head{display:flex;align-items:center;gap:8px;width:100%;padding:9px 12px;border:0;background:none;color:inherit;font:inherit;text-align:left}
button.tidecheck-head{cursor:pointer}
.tidecheck-head svg{flex:none;color:var(--tc)}
.tidecheck-word{font-weight:600;color:var(--tc);white-space:nowrap}
.tidecheck-sum{flex:1;min-width:0;color:var(--dsw-alias-label-secondary,inherit);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.tidecheck-time{color:var(--dsw-alias-label-tertiary,inherit);white-space:nowrap}
.tidecheck-row{display:grid;grid-template-columns:110px 1fr auto;gap:4px 12px;padding:7px 12px}
.tidecheck-row>:first-child{color:var(--dsw-alias-label-secondary,inherit)}
.tidecheck-row>*{min-width:0;overflow-wrap:anywhere}
.tidecheck-row pre{grid-column:1/-1;margin:4px 0 2px;padding:8px 10px;max-height:260px;overflow:auto;border-radius:8px;background:var(--dsw-alias-markdown-code-block,rgba(127,127,127,.1));font:12px/1.5 var(--ds-font-family-code,ui-monospace,Consolas,monospace);white-space:pre-wrap}
.tidecheck-text{margin:0;padding:8px 12px;color:var(--dsw-alias-label-secondary,inherit);overflow-wrap:anywhere}
.tidecheck-acts{display:flex;flex-wrap:wrap;gap:8px;padding:8px 12px}
.tidecheck-acts button{padding:5px 11px;border:1px solid var(--dsw-alias-border-l2,rgba(127,127,127,.3));border-radius:8px;background:none;color:inherit;font:inherit;cursor:pointer}
.tidecheck-acts button:hover:not(:disabled),button.tidecheck-head:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.12))}
.tidecheck button:focus-visible{outline:2px solid var(--dsw-focus-ring-color,#3b82f6);outline-offset:-2px}
.tidecheck button:disabled{opacity:.55;cursor:default}
.tidecheck-spin{animation:tidecheck-spin 1s linear infinite;transform-origin:center}
@keyframes tidecheck-spin{to{transform:rotate(1turn)}}
@media (prefers-reduced-motion:reduce){.tidecheck-spin{animation:none}}
@media (max-width:520px){.tidecheck-row{grid-template-columns:1fr auto}.tidecheck-row>:first-child{grid-column:1/-1}}`;

const STATES = {
  asking: ['busy', 'Waiting for your answer', 'spin'], checking: ['busy', 'Checking', 'spin'], fixing: ['busy', 'Fixing', 'spin'],
  passed: ['good', 'Passed', 'tick'], partly: ['warn', 'Partly checked', 'half'], failed: ['bad', 'Failed', 'cross'],
  unverified: ['plain', 'Not verified', 'dash'], paused: ['warn', 'Paused', 'pause'],
};
const SHAPES = { tick: 'M3.5 8.5l3 3 6-7', cross: 'M4 4l8 8M12 4l-8 8', dash: 'M4 8h8', pause: 'M6 4v8M10 4v8', half: 'M8 3v6M8 12v.5', spin: 'M8 2.5a5.5 5.5 0 1 1-5.5 5.5' };
const Icon = ({ kind }) => h('svg', { width: 16, height: 16, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true, className: kind === 'spin' ? 'tidecheck-spin' : undefined }, h('path', { d: SHAPES[kind] }));
const RESULT = { passed: 'Passed', failed: 'Failed', missing: 'Could not start', timeout: 'Took too long', stopped: 'Stopped' };
const time = ms => ms < 1000 ? 'under 1 s' : ms < 60e3 ? `${Math.round(ms / 1000)} s` : `${Math.floor(ms / 60e3)} min ${Math.round(ms % 60e3 / 1000)} s`;
const url = path => new URL('dsh-tidecheck/' + path, document.baseURI);

// Which turns are on screen. The newest one looks for news now and then, because /check can add a card to it at any time.
const turns = new Map(), CHANGED = 'tidecheck:turns';
const isNewest = (session, number) => number === Math.max(...(turns.get(session) ?? [number]));

function TideCheckCard({ sessionId, turn }) {
  const number = turn.turn, open = turn.status !== 'closed';
  const [card, setCard] = React.useState(null), [shown, setShown] = React.useState(null), [busy, setBusy] = React.useState(false), [problem, setProblem] = React.useState(''), [newest, setNewest] = React.useState(true);
  const load = React.useCallback(async () => {
    try { const r = await fetch(url('cards') + '?session=' + encodeURIComponent(sessionId) + (isNewest(sessionId, number) ? '&newest=' + number : '')); if (r.ok) setCard((await r.json())[number] ?? null); } catch {}
  }, [sessionId, number]);
  const moving = open || card && STATES[card.state]?.[0] === 'busy';
  React.useEffect(() => {
    let live = true, timer;
    const tick = async () => { if (!document.hidden || moving) await load(); if (live && (moving || newest)) timer = setTimeout(tick, moving ? 1500 : 4000); };
    tick(); return () => { live = false; clearTimeout(timer); };
  }, [load, moving, newest]);
  React.useEffect(() => {
    const all = turns.get(sessionId) ?? new Set(), tell = () => window.dispatchEvent(new Event(CHANGED)), f = () => setNewest(isNewest(sessionId, number));
    turns.set(sessionId, all.add(number)); window.addEventListener(CHANGED, f); tell();
    return () => { window.removeEventListener(CHANGED, f); all.delete(number); if (!all.size) turns.delete(sessionId); tell(); };
  }, [sessionId, number]);
  if (!card || !STATES[card.state]) return null;
  // After a restart an unfinished check must not look as if it still runs.
  const stale = !open && STATES[card.state][0] === 'busy' && Date.now() - card.at > 16 * 60e3;
  const [tone, word, icon] = STATES[stale ? 'unverified' : card.state];
  const act = async action => {
    setBusy(true); setProblem('');
    try {
      const r = await fetch(url('act'), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ session: sessionId, turn: number, action }) });
      if (!r.ok) setProblem((await r.json().catch(() => ({}))).error || 'That did not work.');
    } catch { setProblem('DeepSeek Harness did not answer.'); }
    await new Promise(f => setTimeout(f, 300)); await load(); setBusy(false);
  };
  const results = card.results ?? [], weak = card.weak ?? [], idle = tone !== 'busy' && !open;
  const paused = card.state === 'paused' || !!card.paused;
  const expanded = shown ?? (tone === 'bad' || tone === 'warn' || paused && tone !== 'busy');
  const sum = stale ? 'The checks were interrupted.' : card.note || results.map(r => `${r.label}: ${r.summary || RESULT[r.status].toLowerCase()}`).join(' · ') + (card.state === 'passed' && card.fixes ? ` after ${card.fixes} ${card.fixes === 1 ? 'fix' : 'fixes'}` : '');
  const label = card.state === 'fixing' ? `Fixing, try ${card.fixes} of ${card.maxFixes}` : word;
  const total = results.reduce((n, r) => n + r.ms, 0);
  const more = results.length > 0 || weak.length > 0 || paused || !!card.note;
  return h('section', { className: 'tidecheck', 'data-tone': tone, 'data-state': card.state, 'aria-label': 'TideCheck result' },
    h('button', { type: 'button', className: 'tidecheck-head', 'aria-expanded': more ? expanded : undefined, disabled: !more, onClick: () => setShown(!expanded), style: more ? undefined : { opacity: 1 } },
      h(Icon, { kind: icon }), h('span', { className: 'tidecheck-word', role: 'status' }, label),
      h('span', { className: 'tidecheck-sum' }, expanded ? '' : sum), total > 0 && h('span', { className: 'tidecheck-time' }, time(total))),
    expanded && (card.note || stale) && h('p', { className: 'tidecheck-text' }, sum),
    expanded && results.map(r => h('div', { className: 'tidecheck-row', key: r.id }, h('span', null, r.label),
      h('span', null, r.summary || RESULT[r.status], r.older && ' (it already failed this way before this task)'), h('span', { className: 'tidecheck-time' }, time(r.ms)),
      r.status !== 'passed' && r.output && h('pre', { tabIndex: 0, 'aria-label': `Output of ${r.label}` }, r.output))),
    expanded && card.left && h('p', { className: 'tidecheck-text' }, card.left),
    expanded && weak.length > 0 && h('p', { className: 'tidecheck-text' }, `Tests that now check less${card.accepted ? ' (you accepted this)' : ''}: `, weak.map(w => `${w.file} (${w.why})`).join(', ')),
    expanded && card.fixes > 0 && h('p', { className: 'tidecheck-text' }, `DeepSeek tried ${card.fixes} ${card.fixes === 1 ? 'fix' : 'fixes'}.`),
    expanded && card.paused && h('p', { className: 'tidecheck-text' }, 'The task itself is still paused. ' + card.paused),
    problem && h('p', { className: 'tidecheck-text', role: 'alert' }, problem),
    expanded && idle && h('div', { className: 'tidecheck-acts' },
      paused && newest && h('button', { type: 'button', disabled: busy, onClick: () => act('continue') }, 'Continue'),
      h('button', { type: 'button', disabled: busy, onClick: () => act('run') }, card.state === 'paused' || !results.length ? 'Run checks' : 'Run again'),
      card.state === 'partly' && weak.length > 0 && !card.accepted && h('button', { type: 'button', disabled: busy, onClick: () => act('accept') }, 'Accept the test changes')));
}

function apply(ctx) {
  ctx.effect(() => {
    const style = document.createElement('style'); style.id = 'dsh-tidecheck-style'; style.textContent = CSS; document.head.append(style);
    return () => style.remove();
  });
  ctx.slots.inject('conversation.chat.turnTail', () => ctx.slots.register({ name: 'conversation.chat.turnTail', id: 'dsh-tidecheck', order: 40 }, TideCheckCard));
}
return { inject: ['slots'], apply };
} });
