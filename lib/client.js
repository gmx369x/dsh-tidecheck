// TideCheck result card and Health page. Plain text only: program output is never treated as HTML.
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
@media (max-width:520px){.tidecheck-row{grid-template-columns:1fr auto}.tidecheck-row>:first-child{grid-column:1/-1}}
.tidecheck-points{list-style:none;margin:0;padding:8px 12px;display:grid;gap:7px}
.tidecheck-points li{--tc:var(--dsw-alias-label-secondary,#64748b);display:flex;gap:8px;min-width:0}
.tidecheck-points li[data-tone=good]{--tc:var(--dsw-alias-state-success-primary,#15803d)}
.tidecheck-points svg{flex:none;margin-top:2px;color:var(--tc)}
.tidecheck-points span{min-width:0;overflow-wrap:anywhere}
.tidecheck-points small{display:block;font-size:12px;color:var(--dsw-alias-label-secondary,inherit)}
.tidecheck-dot{flex:none;width:6px;height:6px;margin:7px 5px 0;border-radius:50%;background:var(--tc)}
.tidecheck-title{font-weight:600;white-space:nowrap}
.tidecheck-dock{box-sizing:border-box;width:calc(100% - var(--dsh-composer-side-clearance,0px)*2 - var(--dsh-composer-dock-inset,0px)*4);max-width:calc(var(--dsh-composer-card-max-width,100%) - var(--dsh-composer-dock-inset,0px)*4);margin:0 auto 8px;max-height:min(320px,45vh);overflow:auto}
.tidecheck-edit{display:grid;gap:6px;padding:8px 12px 0}
.tidecheck-edit input{box-sizing:border-box;width:100%;min-width:0;padding:6px 9px;border:1px solid var(--dsw-alias-border-l2,rgba(127,127,127,.3));border-radius:8px;background:var(--dsw-alias-bg-base,transparent);color:inherit;font:inherit}
.tidecheck-edit .tidecheck-acts{padding:4px 0 10px}
.tidecheck-pick{display:inline-flex;align-items:center;gap:6px;font-size:13px;color:var(--dsw-alias-label-secondary,inherit)}
.tidecheck-pick select{max-width:130px;padding:4px 6px;border:1px solid var(--dsw-alias-border-l2,rgba(127,127,127,.3));border-radius:8px;background:var(--dsw-alias-bg-base,transparent);color:var(--dsw-alias-label-primary,inherit);font:inherit}
.tidecheck-pick option{background:var(--dsw-alias-bg-base,Canvas);color:var(--dsw-alias-label-primary,CanvasText)}
:is(.tidecheck-edit input,.tidecheck-pick select):focus-visible{outline:2px solid var(--dsw-focus-ring-color,#3b82f6);outline-offset:1px}
.tidehealth{height:100%;overflow:auto;color:var(--dsw-alias-label-primary,inherit);font-size:14px;line-height:1.55}
.tidehealth-in{max-width:760px;margin:0 auto;padding:28px 24px 48px;display:grid;gap:16px}
.tidehealth h1,.tidehealth h2,.tidehealth p,.tidehealth ul,.tidehealth ol{margin:0;padding:0}
.tidehealth h1{font-size:20px;font-weight:600}
.tidehealth h2{font-size:15px;font-weight:600}
.tidehealth section{--tc:var(--dsw-alias-label-secondary,#64748b);min-width:0;border:1px solid var(--dsw-alias-border-l2,rgba(127,127,127,.25));border-radius:14px;padding:16px 18px;background:var(--dsw-alias-bg-layer-1,transparent);display:grid;gap:10px}
.tidehealth [data-tone=good]{--tc:var(--dsw-alias-state-success-primary,#15803d)}
.tidehealth [data-tone=bad]{--tc:var(--dsw-alias-state-error-primary,#dc2626)}
.tidehealth [data-tone=warn]{--tc:var(--dsw-alias-state-warn-primary,#b45309)}
.tidehealth [data-tone=busy]{--tc:var(--dsw-alias-state-business-primary,#2563eb)}
.tidehealth-line{display:flex;align-items:center;gap:10px;min-width:0}
.tidehealth-line svg{flex:none;color:var(--tc)}
.tidehealth-line>:last-child{min-width:0;overflow-wrap:anywhere}
.tidehealth-soft{color:var(--dsw-alias-label-secondary,inherit);overflow-wrap:anywhere}
.tidehealth ul,.tidehealth ol{list-style:none;display:grid;gap:8px}
.tidehealth-item{display:grid;gap:4px;padding-top:10px;border-top:1px solid var(--dsw-alias-border-l1,rgba(127,127,127,.15))}
.tidehealth-item b{font-weight:600;overflow-wrap:anywhere}
.tidehealth-facts{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:12px}
.tidehealth-facts b{display:block;font-size:18px;font-weight:600}
.tidehealth form{display:grid;gap:10px}
.tidehealth label{display:grid;gap:4px;min-width:0}
.tidehealth select,.tidehealth input{box-sizing:border-box;width:100%;min-width:0;padding:8px 10px;border:1px solid var(--dsw-alias-border-l2,rgba(127,127,127,.3));border-radius:8px;background:var(--dsw-alias-bg-base,transparent);color:inherit;font:inherit}
.tidehealth option{background:var(--dsw-alias-bg-base,Canvas);color:var(--dsw-alias-label-primary,CanvasText)}
.tidehealth-acts{display:flex;flex-wrap:wrap;gap:8px}
.tidehealth button{padding:6px 13px;border:1px solid var(--dsw-alias-border-l2,rgba(127,127,127,.3));border-radius:8px;background:none;color:inherit;font:inherit;cursor:pointer}
.tidehealth button:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.12))}
.tidehealth button:disabled{opacity:.55;cursor:default}
.tidehealth :is(button,select,input):focus-visible{outline:2px solid var(--dsw-focus-ring-color,#3b82f6);outline-offset:1px}
@media (max-width:520px){.tidehealth-in{padding:18px 12px 36px}}`;

const STATES = {
  asking: ['busy', 'Waiting for your answer', 'spin'], checking: ['busy', 'Checking', 'spin'], fixing: ['busy', 'Fixing', 'spin'],
  writing: ['busy', 'Writing tests', 'spin'], passed: ['good', 'Passed', 'tick'], partly: ['warn', 'Partly checked', 'half'], failed: ['bad', 'Failed', 'cross'],
  unverified: ['plain', 'Not verified', 'dash'], paused: ['warn', 'Paused', 'pause'], interrupted: ['warn', 'Interrupted', 'pause'],
};
const SHAPES = { flag: 'M4 14V2.5M4 3h8l-2 2.7 2 2.8H4', look: 'M1.8 8S4 3.8 8 3.8 14.2 8 14.2 8 12 12.2 8 12.2 1.8 8 1.8 8zM8 6.6v2.8M6.6 8h2.8', tick: 'M3.5 8.5l3 3 6-7', cross: 'M4 4l8 8M12 4l-8 8', dash: 'M4 8h8', pause: 'M6 4v8M10 4v8', half: 'M8 3v6M8 12v.5', spin: 'M8 2.5a5.5 5.5 0 1 1-5.5 5.5' };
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
  const points = card.points ?? [], tested = points.filter(p => p.state === 'tested').length, starter = tone !== 'busy' && card.starter;
  const results = card.results ?? [], weak = card.weak ?? [], idle = tone !== 'busy' && !open;
  const cut = card.state === 'interrupted', paused = card.state === 'paused' || !!card.paused || cut;
  const expanded = shown ?? (tone === 'bad' || tone === 'warn' || tone === 'plain' && points.length > 0 || paused && tone !== 'busy');
  const covered = tone !== 'busy' && points.length ? ` · ${tested} of ${many(points.length, 'point')} covered by a test` : '';
  const sum = stale ? 'The checks were interrupted.' : cut ? 'DeepSeek Harness closed before this task was finished.' : card.note ? card.note + (expanded ? '' : covered) : results.map(r => `${r.label}: ${r.summary || RESULT[r.status].toLowerCase()}`).join(' · ') + covered + (card.state === 'passed' && card.fixes ? ` after ${card.fixes} ${card.fixes === 1 ? 'fix' : 'fixes'}` : '');
  const label = card.state === 'fixing' ? `Fixing, try ${card.fixes} of ${card.maxFixes}` : word;
  const total = results.reduce((n, r) => n + r.ms, 0);
  const more = results.length > 0 || points.length > 0 || weak.length > 0 || paused || !!card.note;
  return h('section', { className: 'tidecheck', 'data-tone': tone, 'data-state': card.state, 'aria-label': 'TideCheck result' },
    h('button', { type: 'button', className: 'tidecheck-head', 'aria-expanded': more ? expanded : undefined, disabled: !more, onClick: () => setShown(!expanded), style: more ? undefined : { opacity: 1 } },
      h(Icon, { kind: icon }), h('span', { className: 'tidecheck-word', role: 'status' }, label),
      h('span', { className: 'tidecheck-sum' }, expanded ? '' : sum), total > 0 && h('span', { className: 'tidecheck-time' }, time(total))),
    expanded && (card.note || stale || cut) && h('p', { className: 'tidecheck-text' }, sum),
    expanded && results.map(r => h('div', { className: 'tidecheck-row', key: r.id }, h('span', null, r.label),
      h('span', null, r.summary || RESULT[r.status], r.older && ' (it already failed this way before this task)'), h('span', { className: 'tidecheck-time' }, time(r.ms)),
      r.status !== 'passed' && r.output && h('pre', { tabIndex: 0, 'aria-label': `Output of ${r.label}` }, r.output))),
    expanded && starter && h('p', { className: 'tidecheck-text' }, 'DeepSeek wrote these tests itself, so they are weaker proof than yours. ' + (starter.total ? `TideCheck also ran them on an empty version of the code: ${starter.noticed} of ${starter.total} noticed.` : 'TideCheck could not find out whether they would notice a mistake.')),
    expanded && tone !== 'busy' && points.length > 0 && h('ul', { className: 'tidecheck-points', 'aria-label': 'What done means' }, points.map((p, i) => h('li', { key: i, 'data-tone': p.state === 'tested' ? 'good' : 'plain' },
      h(Icon, { kind: p.state === 'tested' ? 'tick' : 'look' }), h('span', null, p.text, h('small', null, p.state === 'tested' ? `Covered by the passing test "${p.test}"` : 'No passing test for this. Please look at it yourself.'))))),
    expanded && card.left && h('p', { className: 'tidecheck-text' }, card.left),
    expanded && weak.length > 0 && h('p', { className: 'tidecheck-text' }, `Tests that now check less${card.accepted ? ' (you accepted this)' : ''}: `, weak.map(w => `${w.file} (${w.why})`).join(', ')),
    expanded && card.fixes > 0 && h('p', { className: 'tidecheck-text' }, `DeepSeek tried ${card.fixes} ${card.fixes === 1 ? 'fix' : 'fixes'}.`),
    expanded && card.paused && h('p', { className: 'tidecheck-text' }, 'The task itself is still paused. ' + card.paused),
    problem && h('p', { className: 'tidecheck-text', role: 'alert' }, problem),
    expanded && idle && h('div', { className: 'tidecheck-acts' },
      paused && newest && h('button', { type: 'button', disabled: busy, onClick: () => act('continue') }, 'Continue'),
      h('button', { type: 'button', disabled: busy, onClick: () => act('run') }, card.state === 'paused' || !results.length ? 'Run checks' : 'Run again'),
      card.state === 'partly' && weak.length > 0 && !card.accepted && h('button', { type: 'button', disabled: busy, onClick: () => act('accept') }, 'Accept the test changes'),
      card.state === 'partly' && starter && h('button', { type: 'button', disabled: busy, onClick: () => act('accept') }, 'Accept these tests')));
}

// Above the message box while DeepSeek works: what "done" means for this task.
function PointsDock({ sessionId }) {
  const [data, setData] = React.useState(null), [open, setOpen] = React.useState(true), [draft, setDraft] = React.useState(null), [problem, setProblem] = React.useState(''), [busy, setBusy] = React.useState(false);
  const load = React.useCallback(async () => { try { const r = await fetch(url('points') + '?session=' + encodeURIComponent(sessionId)); if (r.ok) setData(await r.json()); } catch {} }, [sessionId]);
  React.useEffect(() => { let live = true, timer; const tick = async () => { if (!document.hidden) await load(); if (live) timer = setTimeout(tick, 2500); }; tick(); return () => { live = false; clearTimeout(timer); }; }, [load]);
  if (!draft && (!data?.running || !data.points.length)) return null;
  const send = async points => { setBusy(true); const error = await post('act', { action: 'points', session: sessionId, points }); setBusy(false); setProblem(error); if (!error) { setDraft(null); await load(); } };
  const change = (i, v) => setDraft(draft.map((t, n) => n === i ? v : t));
  return h('section', { className: 'tidecheck tidecheck-dock', 'aria-label': 'What done means' },
    h('button', { type: 'button', className: 'tidecheck-head', 'aria-expanded': open || !!draft, onClick: () => { if (!draft) setOpen(!open); } }, h(Icon, { kind: 'flag' }), h('span', { className: 'tidecheck-title' }, 'What "done" means'), h('span', { className: 'tidecheck-sum' }, many((draft ?? data.points).length, 'point') + (data?.edited ? ', changed by you' : ''))),
    draft ? h('form', { className: 'tidecheck-edit', onSubmit: e => { e.preventDefault(); send(draft.filter(t => t.trim())); } },
        draft.map((t, i) => h('input', { key: i, value: t, maxLength: 200, 'aria-label': `Point ${i + 1}`, autoFocus: i === 0, onChange: e => change(i, e.target.value) })),
        h('div', { className: 'tidecheck-acts' }, h('button', { type: 'submit', disabled: busy || !draft.some(t => t.trim()) }, 'Save'), draft.length < 5 && h('button', { type: 'button', onClick: () => setDraft([...draft, '']) }, 'Add a point'), h('button', { type: 'button', onClick: () => { setDraft(null); setProblem(''); } }, 'Cancel')))
      : open && h(React.Fragment, null, h('ul', { className: 'tidecheck-points' }, data.points.map((p, i) => h('li', { key: i }, h('span', { className: 'tidecheck-dot', 'aria-hidden': true }), h('span', null, p.text)))),
        h('div', { className: 'tidecheck-acts' }, h('button', { type: 'button', onClick: () => setDraft(data.points.map(p => p.text)) }, 'Change'), h('button', { type: 'button', disabled: busy, onClick: () => send([]) }, 'Skip points'))),
    problem && h('p', { className: 'tidecheck-text', role: 'alert' }, problem));
}

// On the new-chat screen: which tools DeepSeek gets in this chat.
const useFocus = session => {
  const [data, setData] = React.useState(null);
  const load = React.useCallback(async () => { try { const r = await fetch(url('focus') + (session ? '?session=' + encodeURIComponent(session) : '')); if (r.ok) setData(await r.json()); } catch {} }, [session]);
  React.useEffect(() => { load(); }, [load]);
  return [data?.sets ? data : null, load];
};
const saves = s => s.count ? `Hides ${many(s.count, 'tool')} for: ${s.hides}. DeepSeek reads about ${s.tokens.toLocaleString('en')} tokens less.` : 'DeepSeek can use every tool.';
function FocusPick({ sessionId }) {
  const [data, load] = useFocus(sessionId); if (!data || data.fixed) return null;
  const now = data.sets.find(s => s.id === data.set);
  return h('label', { className: 'tidecheck-pick', title: saves(now) }, h('span', null, 'Tools'), h('select', { value: data.set, onChange: async e => { await post('choose', { session: sessionId, set: e.target.value }); await load(); } }, data.sets.map(s => h('option', { key: s.id, value: s.id }, s.label))));
}
function FocusSection() {
  const [data, load] = useFocus(); if (!data) return null;
  return h('section', { 'aria-label': 'Tools for new chats' }, h('h2', null, 'Tools for new chats'),
    h('p', { className: 'tidehealth-soft' }, 'Fewer tools make it easier for DeepSeek to choose the right one. Nothing is uninstalled, and you can pick another set for each new chat.'),
    h('label', null, 'Standard set', h('select', { value: data.standard, onChange: async e => { await post('choose', { standard: e.target.value }); await load(); } }, data.sets.map(s => h('option', { key: s.id, value: s.id }, s.label)))),
    h('p', { className: 'tidehealth-soft', role: 'status' }, saves(data.sets.find(s => s.id === data.standard))));
}

// The Health page.
const PAGE = 'dsh-tidecheck-health', SNAPSHOTS = 'dsh-undo-snapshots';
const Pulse = ({ size = 18 }) => h('svg', { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true }, h('path', { d: 'M3 12h4l2.5-6 4.5 12 2.5-6H21' }));
const ago = at => { const m = Math.round((Date.now() - at) / 60e3); return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : m < 2880 ? 'yesterday' : `${Math.round(m / 1440)} days ago`; };
const TONES = { safe: ['good', 'tick'], slower: ['warn', 'half'], broken: ['bad', 'cross'], untested: ['plain', 'dash'] };
const many = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;
const post = async (path, body) => {
  try { const r = await fetch(url(path), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }); return r.ok ? '' : (await r.json().catch(() => ({}))).error || 'That did not work.'; }
  catch { return 'DeepSeek Harness did not answer.'; }
};

function Rehearsal({ data, plugins, wanted, reload }) {
  const [pick, setPick] = React.useState(''), [text, setText] = React.useState(''), [problem, setProblem] = React.useState(''), [busy, setBusy] = React.useState(false);
  const field = React.useRef(null), names = Object.keys(plugins).sort();
  React.useEffect(() => { if (wanted?.name) { setPick(wanted.name); setText(''); setProblem(''); field.current?.focus(); } }, [wanted]);
  const other = pick === '*', running = data?.running, result = data?.result;
  const send = async body => { setBusy(true); setProblem(await post('rehearse', body)); await reload(); setBusy(false); };
  const [tone, icon] = TONES[result?.state] ?? [];
  return h('section', { 'aria-label': 'Try an update first' },
    h('h2', null, 'Try an update first'),
    h('p', { className: 'tidehealth-soft' }, 'TideCheck installs it in a separate copy, starts the copy, has four pretend chats and looks at the screen. Your own setup is not changed. It costs no DeepSeek credit and takes one to four minutes.'),
    running
      ? h('div', { style: { display: 'grid', gap: 10 }, 'data-tone': 'busy' },
          h('p', { className: 'tidehealth-line', role: 'status' }, h(Icon, { kind: 'spin' }), h('span', null, `${data.steps[data.step]} (step ${data.step + 1} of ${data.steps.length})`)),
          h('p', { className: 'tidehealth-soft' }, `Trying ${data.spec}. You can keep working.`),
          h('div', { className: 'tidehealth-acts' }, h('button', { type: 'button', disabled: busy, onClick: () => send({ action: 'stop' }) }, 'Stop')))
      : h('form', { onSubmit: e => { e.preventDefault(); send(other ? { spec: text } : { plugin: pick }); } },
          h('label', null, 'Plugin', h('select', { ref: field, value: pick, onChange: e => { setPick(e.target.value); setProblem(''); } },
            h('option', { value: '' }, 'Choose a plugin'), h('option', { value: '*' }, 'Another plugin or a link'), names.map(n => h('option', { key: n, value: n }, `${n} (you have ${plugins[n]})`)))),
          other && h('label', null, 'Name or link', h('input', { value: text, onChange: e => setText(e.target.value), placeholder: 'dsh-context or https://github.com/name/plugin', spellCheck: false, autoComplete: 'off', maxLength: 300 })),
          h('p', { className: 'tidehealth-soft' }, 'The plugin\'s code runs on your PC during the test, as it would after installing. Only try plugins you trust.'),
          h('div', { className: 'tidehealth-acts' }, h('button', { type: 'submit', disabled: busy || !pick || other && !text.trim() }, 'Try it in a copy'))),
    problem && h('p', { className: 'tidehealth-soft', role: 'alert' }, problem),
    !running && data?.stopped && h('p', { className: 'tidehealth-soft', role: 'status' }, 'Stopped. The copy was removed.'),
    !running && result && h('div', { className: 'tidehealth-item', 'data-tone': tone, 'data-result': result.state },
      h('p', { className: 'tidehealth-line', role: 'status' }, h(Icon, { kind: icon }), h('b', null, `${result.title}: ${result.plugin ?? data.spec}${result.to ? result.from && result.from !== result.to ? ` ${result.from} → ${result.to}` : ` ${result.to}` : ''}`)),
      h('ul', null, result.points.map((p, i) => h('li', { key: i, className: 'tidehealth-soft' }, p))),
      h('p', { className: 'tidehealth-soft' }, (result.state === 'safe' || result.state === 'slower' ? 'Install it on the Plugins page when you are ready. ' : '') + `Tried ${ago(data.at)}, in ${time(data.took)}.`)));
}

function HealthPage({ open }) {
  const [data, setData] = React.useState(null), [lost, setLost] = React.useState(false), [wanted, setWanted] = React.useState(null);
  const load = React.useCallback(async () => { try { const r = await fetch(url('health')); if (!r.ok) throw 0; setData(await r.json()); setLost(false); } catch { setLost(true); } }, []);
  const running = data?.rehearsal?.running, waiting = !data || !data.ready;
  React.useEffect(() => {
    let live = true, timer;
    const tick = async () => { if (!document.hidden) await load(); if (live) timer = setTimeout(tick, running || waiting ? 1500 : 10000); };
    tick(); return () => { live = false; clearTimeout(timer); };
  }, [load, running, waiting]);
  if (!data?.ready) return h('div', { className: 'tidehealth' }, h('div', { className: 'tidehealth-in' }, h('h1', null, 'Health'), h('p', { className: 'tidehealth-soft', role: 'status' }, lost ? 'DeepSeek Harness did not answer. Trying again…' : 'Looking at your plugins…')));
  const { failed, faults, changes, sinceGood, plugins } = data, down = new Set(failed.map(f => f.plugin)), old = faults.filter(f => !down.has(f.plugin));
  const names = new Set(old.map(f => f.plugin)), tone = failed.length ? 'bad' : old.length ? 'warn' : 'good';
  const headline = failed.length ? `${many(failed.length, 'plugin')} did not start` : old.length ? `Everything started, but ${many(names.size, 'plugin')} had an error` : 'Everything is working';
  const row = (f, i, text) => h('li', { className: 'tidehealth-item', key: i }, h('b', null, f.plugin ?? 'A part of the app'), h('span', { className: 'tidehealth-soft' }, text),
    plugins[f.plugin] && data.canRehearse && h('div', { className: 'tidehealth-acts' }, h('button', { type: 'button', disabled: running, onClick: () => setWanted({ name: f.plugin }) }, 'Try its newest version')));
  return h('div', { className: 'tidehealth' }, h('div', { className: 'tidehealth-in' },
    h('h1', null, 'Health'),
    h('section', { 'data-tone': tone, 'data-health': tone, 'aria-label': 'Problems' },
      h('div', { className: 'tidehealth-line' }, h(Icon, { kind: { good: 'tick', warn: 'half', bad: 'cross' }[tone] }), h('h2', { role: 'status' }, headline)),
      tone === 'good' && h('p', { className: 'tidehealth-soft' }, `All ${many(Object.keys(plugins).length, 'plugin')} started, and none had an error in the last 7 days.`),
      failed.length > 0 && h('p', { className: 'tidehealth-soft' }, 'You can update a faulty plugin, or turn it off on the Plugins page.'),
      (failed.length > 0 || old.length > 0) && h('ul', null, failed.map((f, i) => row(f, 'f' + i, f.text)), old.map((f, i) => row(f, 'o' + i, `${f.text} (${f.count > 1 ? f.count + ' times, last ' : ''}${ago(f.at)})`))),
      failed.length > 0 && sinceGood.length > 0 && h('div', { className: 'tidehealth-item' }, h('b', null, `Changed since everything last worked, ${ago(data.good)}`), h('ul', null, sinceGood.map((t, i) => h('li', { key: i, className: 'tidehealth-soft' }, t)))),
      data.resting && h('p', { className: 'tidehealth-soft' }, `TideCheck itself had three faults today, so parts of this page rest until tomorrow. The last one: ${data.resting}`),
      open && plugins['dsh-undo-savepoint'] && failed.length > 0 && h('div', { className: 'tidehealth-acts' }, h('button', { type: 'button', onClick: () => open(SNAPSHOTS) }, 'Open Snapshot Manager'))),
    data.canRehearse && h(Rehearsal, { data: data.rehearsal, plugins, wanted, reload: load }),
    h(FocusSection),
    h('section', { 'aria-label': 'Recent changes' }, h('h2', null, 'Recent changes'),
      changes.length ? h('ul', null, changes.slice(0, 8).map((c, i) => h('li', { key: i, className: 'tidehealth-soft' }, `${c.text}, ${ago(c.at)}`))) : h('p', { className: 'tidehealth-soft' }, 'Nothing has changed since TideCheck started watching.')),
    h('section', { 'aria-label': 'Numbers' }, h('h2', null, 'Numbers'),
      h('div', { className: 'tidehealth-facts' },
        h('div', null, h('b', null, time(data.startMs)), h('span', { className: 'tidehealth-soft' }, 'last start')),
        h('div', null, h('b', null, Object.keys(plugins).length), h('span', { className: 'tidehealth-soft' }, 'plugins on')),
        h('div', null, h('b', null, data.tools ?? '–'), h('span', { className: 'tidehealth-soft' }, data.tools ? 'tools DeepSeek can use' : 'tools, known after a chat'))),
      data.atEnd.length > 1 && h('p', { className: 'tidehealth-soft' }, `These plugins act when a task ends: ${data.atEnd.join(', ')}. If tasks do not end by themselves, look at these first.`))));
}

function apply(ctx) {
  ctx.effect(() => {
    const style = document.createElement('style'); style.id = 'dsh-tidecheck-style'; style.textContent = CSS; document.head.append(style);
    return () => style.remove();
  });
  ctx.slots.inject('conversation.chat.turnTail', () => ctx.slots.register({ name: 'conversation.chat.turnTail', id: 'dsh-tidecheck', order: 40 }, TideCheckCard));
  ctx.slots.inject('conversation.input.dock', () => ctx.slots.register({ name: 'conversation.input.dock', id: 'dsh-tidecheck-points', order: 8, inject: sessionId => ({ sessionId }) }, PointsDock));
  ctx.slots.inject('conversation.hero.options', () => ctx.slots.register({ name: 'conversation.hero.options', id: 'dsh-tidecheck-tools', order: 40, inject: sessionId => ({ sessionId }) }, FocusPick));
  ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({ name: 'sidebar.panellist', id: PAGE, order: 31, label: () => 'Health' }, props => h(Pulse, { size: typeof props?.size === 'number' ? props.size : undefined })));
  // The button that opens another page appears only where the app allows it.
  let layout; try { ctx.inject(['layout'], scope => { layout = scope.layout; scope.effect(() => () => { layout = undefined; }); }); } catch {}
  ctx.slots.inject('main', () => ctx.slots.register({ name: 'main', key: PAGE }, () => h(HealthPage, { open: layout?.selectPanel ? id => layout.selectPanel(id) : undefined })));
}
return { inject: ['slots'], apply };
} });
