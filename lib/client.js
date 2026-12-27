// TideCheck on screen: result card, goal card, Tools menu and Health page. Plain text only: program output is never treated as HTML.
window.__ModuleLoader__.load({ id: 'dsh-tidecheck', factory(require) {
const React = require('react'), h = React.createElement;
const CSS = `
.tidecheck,.tidehealth,.tidemenu{--tc:var(--dsw-alias-label-secondary,#64748b);--t1:var(--dsw-alias-label-primary,inherit);--t2:var(--dsw-alias-label-secondary,inherit);--line:var(--dsw-alias-border-l1,rgba(127,127,127,.15));--edge:var(--dsw-alias-border-l2,rgba(127,127,127,.25));--track:color-mix(in srgb,currentColor 16%,transparent);--good:var(--dsw-alias-state-success-primary,#15803d);--bad:var(--dsw-alias-state-error-primary,#dc2626);--warn:var(--dsw-alias-state-warn-primary,#b45309);--busy:var(--dsw-alias-state-business-primary,#2563eb);--hover:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.12));--ring:var(--dsw-focus-ring-color,#3b82f6)}
:is(.tidecheck,.tidehealth)[data-tone=good],:is(.tidecheck,.tidehealth) [data-tone=good]{--tc:var(--good)}
:is(.tidecheck,.tidehealth)[data-tone=bad],:is(.tidecheck,.tidehealth) [data-tone=bad]{--tc:var(--bad)}
:is(.tidecheck,.tidehealth)[data-tone=warn],:is(.tidecheck,.tidehealth) [data-tone=warn]{--tc:var(--warn)}
:is(.tidecheck,.tidehealth)[data-tone=busy],:is(.tidecheck,.tidehealth) [data-tone=busy]{--tc:var(--busy)}
:is(.tidecheck,.tidehealth) [data-tone=plain]{--tc:var(--dsw-alias-label-secondary,#64748b)}
.tidecheck{margin:8px 0 4px;border:1px solid var(--edge);border-radius:12px;background:var(--dsw-alias-bg-layer-1,transparent);color:var(--t1);font-size:13px;line-height:1.45;overflow:hidden}
.tidecheck button,.tidehealth button{border:0;border-radius:7px;background:none;color:inherit;font:inherit;cursor:pointer}
:is(.tidecheck,.tidehealth) button:hover:not(:disabled){background:var(--hover)}
:is(.tidecheck,.tidehealth) button:disabled{opacity:.55;cursor:default}
:is(.tidecheck,.tidehealth) :is(button,input,select,pre):focus-visible,.tidepick:focus-visible,.tidemenu button:focus-visible{outline:2px solid var(--dsw-focus-ring-color,#3b82f6);outline-offset:-2px}
.tidecheck-bar{display:flex;align-items:center;gap:2px;padding-right:6px}
.tidecheck .tidecheck-head{flex:1;min-width:0;display:flex;align-items:center;gap:8px;min-height:36px;padding:5px 6px 5px 10px;text-align:left}
.tidecheck .tidecheck-head:disabled{opacity:1}
.tidecheck-head svg{flex:none}
.tidecheck-word{font-weight:600;color:color-mix(in srgb,var(--tc) 56%,var(--t1));white-space:nowrap}
.tidecheck-title{font-weight:600;white-space:nowrap}
.tidecheck-sum{flex:1;min-width:0;color:var(--t2);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.tidecheck-time{color:var(--t2);font-size:12px;white-space:nowrap}
.tidecheck-turn{color:var(--t2);transition:transform .15s}
[aria-expanded=true]>.tidecheck-turn{transform:rotate(180deg)}
.tidecheck .tidecheck-mini{padding:3px 8px;font-size:12px;color:var(--t2);white-space:nowrap}
.tidecheck .tidecheck-mini:hover:not(:disabled){color:var(--t1)}
.tidecheck-in{display:grid;gap:8px;padding:2px 12px 10px}
.tidecheck-in p{margin:0;color:var(--t2);overflow-wrap:anywhere}
.tidecheck-tiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(118px,1fr));gap:6px}
.tidecheck-tile{display:grid;gap:5px;align-content:start;min-width:0;padding:7px 9px;border-radius:9px;background:color-mix(in srgb,currentColor 5%,transparent)}
.tidecheck-tile:only-child{max-width:210px}
.tidecheck-tile b{font-weight:600;font-variant-numeric:tabular-nums}
.tidecheck-tile small{display:block;font-size:11.5px;color:var(--t2)}
.tidepips{display:flex;flex-wrap:wrap;gap:3px;min-height:8px;align-items:center}
.tidepips i{width:8px;height:8px;border-radius:2.5px;background:var(--tc)}
.tidepips i[data-off]{background:none;box-shadow:inset 0 0 0 1.5px var(--t2)}
.tidepips i[data-bad]{background:var(--bad)}
.tidebar{display:flex;gap:2px;width:100%;height:6px;border-radius:3px;background:var(--track);overflow:hidden}
.tidebar i,.tidepips .tidebar i{width:auto;height:100%;min-width:2px;border-radius:0;background:var(--tc)}
.tidepips .tidebar i[data-bad]{background:var(--bad)}
.tidemeter{display:inline-block;width:34px;height:5px;border-radius:3px;background:var(--track);overflow:hidden;vertical-align:1px}
.tidemeter i{display:block;height:100%;background:var(--tc)}
.tidecheck-points{list-style:none;margin:0;padding:0;display:grid;gap:4px}
.tidecheck-points li{display:flex;align-items:flex-start;gap:7px;min-width:0}
.tidecheck-points svg{flex:none;margin-top:2px;color:var(--tc)}
.tidecheck-points span{flex:1;min-width:0;overflow-wrap:anywhere}
.tidecheck-points small{flex:0 1 auto;max-width:46%;margin-top:1px;font-size:12px;color:var(--t2);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.tidecheck-no{flex:none;width:17px;height:17px;margin-top:1px;border-radius:50%;font-size:11px;line-height:17px;text-align:center;font-weight:600;background:var(--track)}
.tidecheck-run{display:flex;flex-wrap:wrap;gap:0 10px;align-items:baseline}
.tidecheck-run>:first-child{color:var(--t2)}
.tidecheck-run pre{flex:1 0 100%;box-sizing:border-box;max-width:100%;margin:4px 0 0;padding:8px 10px;max-height:240px;overflow:auto;border-radius:8px;background:var(--dsw-alias-markdown-code-block,rgba(127,127,127,.1));font:12px/1.5 var(--ds-font-family-code,ui-monospace,Consolas,monospace);white-space:pre-wrap}
.tidecheck-foot{display:flex;flex-wrap:wrap;align-items:center;gap:6px 8px;padding-top:8px;border-top:1px solid var(--line)}
.tidecheck-foot p{flex:1 1 220px;min-width:0}
.tidecheck-foot button,.tidehealth .tidehealth-act{padding:4px 10px;box-shadow:inset 0 0 0 1px var(--edge)}
.tidecheck-foot button[data-main]{box-shadow:inset 0 0 0 1.5px var(--tc);font-weight:600}
.tidecheck-spin{animation:tidecheck-spin 1s linear infinite;transform-origin:center}
@keyframes tidecheck-spin{to{transform:rotate(1turn)}}
.tidecheck-dock{box-sizing:border-box;width:calc(100% - var(--dsh-composer-side-clearance,0px)*2 - var(--dsh-composer-dock-inset,0px)*4);max-width:calc(var(--dsh-composer-card-max-width,100%) - var(--dsh-composer-dock-inset,0px)*4);margin:0 auto 6px;max-height:min(220px,32vh);overflow:auto;font-size:12.5px}
.tidecheck-dock .tidecheck-head{min-height:28px;padding:2px 6px 2px 10px}
.tidecheck-dock .tidecheck-in{gap:6px;padding:0 10px 7px}
.tidecheck-dock .tidecheck-points{gap:2px}
.tidecheck-dock .tidemeter{width:26px;height:4px}
.tidecheck-dock .tidecheck-time{min-width:58px;font-variant-numeric:tabular-nums}
.tidecheck-edit input{box-sizing:border-box;width:100%;min-width:0;padding:5px 9px;border:1px solid var(--edge);border-radius:8px;background:none;color:inherit;font:inherit}
.tidepick{display:inline-flex;align-items:center;gap:4px;height:28px;padding:0 8px;border:0;border-radius:8px;background:transparent;color:var(--dsw-alias-label-primary,inherit);font-family:inherit;font-size:13px;font-weight:500;line-height:20px;white-space:nowrap;cursor:pointer}
.tidepick:hover,.tidepick[aria-expanded=true]{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.12))}
.tidepick svg{flex:none}
.tidepick svg:last-child{color:var(--dsw-alias-label-secondary,inherit)}
.tidemenu{box-sizing:border-box;position:fixed;width:340px;max-width:calc(100vw - 16px);inset:auto;margin:0;padding:4px;overflow:auto;border:1px solid var(--edge);border-radius:13px;background:var(--dsw-alias-bg-layer-2,var(--dsw-alias-bg-base,Canvas));color:var(--dsw-alias-label-primary,CanvasText);box-shadow:0 18px 44px -14px rgba(0,0,0,.45);font-size:13px;line-height:1.4}
.tidemenu button,.tideset{display:grid;grid-template-columns:16px 1fr auto;gap:2px 8px;align-items:center;width:100%;padding:7px 9px;border:0;border-radius:9px;background:none;color:inherit;font:inherit;text-align:left;cursor:pointer}
.tidemenu button:hover,.tidemenu button:focus-visible{background:var(--hover)}
.tideset-name{font-weight:500}
.tideset-size{font-size:12px;color:var(--t2);font-variant-numeric:tabular-nums}
.tideset>.tidebar,.tidemenu .tidebar{grid-column:2/-1;height:4px}
.tidemenu small{grid-column:2/-1;font-size:12px;color:var(--t2)}
.tidemenu p{margin:0;padding:5px 9px 6px;font-size:12px;color:var(--t2)}
.tidehealth{height:100%;overflow:auto;color:var(--t1);font-size:13.5px;line-height:1.5}
.tidehealth-in{max-width:820px;margin:0 auto;padding:22px 22px 40px;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;align-items:start}
.tidehealth-in>*{grid-column:1/-1}
.tidehealth-in>[data-half]{grid-column:auto;height:100%;box-sizing:border-box}
.tidehealth :is(h1,h2,p,ul,ol){margin:0;padding:0}
.tidehealth h1{font-size:19px;font-weight:600}
.tidehealth h2{font-size:14px;font-weight:600}
.tidehealth section{min-width:0;border:1px solid var(--edge);border-radius:14px;padding:14px 16px;background:var(--dsw-alias-bg-layer-1,transparent);display:grid;gap:10px;align-content:start}
.tidehealth-soft{color:var(--t2);overflow-wrap:anywhere}
.tidehealth ul{list-style:none;display:grid;gap:8px}
.tidehealth-hero{display:flex;flex-wrap:wrap;align-items:center;gap:10px 14px}
.tidehealth-hero>svg{flex:none}
.tidehealth-hero>div{flex:1 1 210px;min-width:0}
.tidehealth-hero>.tidehealth-facts{flex:0 1 auto;display:flex;flex-wrap:wrap;gap:8px 22px}
.tidehealth-facts>div{display:grid;gap:1px}
.tidehealth-facts b{font-size:17px;font-weight:600;font-variant-numeric:tabular-nums}
.tidehealth-facts small{font-size:12px;color:var(--t2)}
.tidestarts{display:inline-flex;align-items:flex-end;gap:2px;height:16px;margin-left:7px;vertical-align:-1px}
.tidestarts i{width:4px;border-radius:1.5px 1.5px 0 0;background:color-mix(in srgb,currentColor 34%,transparent)}
.tidestarts i:last-child{background:currentColor}
.tidehealth .tidemap{display:flex;flex-wrap:wrap;gap:4px}
.tidemap li{display:grid;place-items:center;width:18px;height:18px;border-radius:5px;background:color-mix(in srgb,var(--tc) 22%,transparent);color:var(--tc)}
.tidemap svg{width:11px;height:11px}
.tidemap li:not([data-tone=good]){box-shadow:inset 0 0 0 1.5px var(--tc)}
.tidehealth-item{display:grid;gap:4px;padding-top:9px;border-top:1px solid var(--line)}
.tidehealth-item b{font-weight:600;overflow-wrap:anywhere}
.tidehealth-line{display:flex;align-items:center;gap:8px;min-width:0}
.tidehealth-line svg{flex:none;color:color-mix(in srgb,var(--tc) 70%,var(--t1))}
.tidehealth-line>:last-child{min-width:0;overflow-wrap:anywhere}
.tidehealth form{display:flex;flex-wrap:wrap;gap:8px;align-items:end}
.tidehealth label:not(.tideset){flex:1 1 220px;display:grid;gap:3px;min-width:0;font-size:12px;color:var(--t2)}
.tidehealth :is(select,input:not([type=radio])){box-sizing:border-box;width:100%;min-width:0;height:32px;padding:0 9px;border:1px solid var(--edge);border-radius:8px;background-color:transparent;color:var(--t1);font:inherit;font-size:13px}
.tidehealth option{background:var(--dsw-alias-bg-base,Canvas);color:var(--dsw-alias-label-primary,CanvasText)}
.tidehealth .tidehealth-act{height:32px;padding:0 13px;font-weight:500}
.tidehealth .tidehealth-act[data-small]{height:27px;justify-self:start;font-size:12.5px}
.tideset{box-sizing:border-box;padding:6px 8px;margin:0 -8px;width:calc(100% + 16px)}
.tideset:hover{background:var(--hover)}
.tideset input{width:14px;height:14px;margin:0;accent-color:var(--busy)}
.tidesets{display:grid;gap:2px;margin:0;padding:0;border:0;min-width:0}
.tidesteps{display:flex;gap:3px}
.tidesteps i{flex:1;height:6px;border-radius:3px;background:var(--track)}
.tidesteps i[data-on],.tidesteps i[data-now]{background:var(--tc)}
.tidesteps i[data-now]{animation:tidecheck-beat 1.4s ease-in-out infinite}
@keyframes tidecheck-beat{50%{opacity:.4}}
.tidehealth .tideline{gap:0}
.tideline li{position:relative;padding:0 0 9px 17px;color:var(--t2);overflow-wrap:anywhere}
.tideline li:before{content:"";position:absolute;left:2px;top:7px;width:7px;height:7px;border-radius:50%;box-shadow:inset 0 0 0 2px var(--t2)}
.tideline li:not(:last-child):after{content:"";position:absolute;left:5px;top:16px;bottom:-5px;width:1px;background:var(--edge)}
.tideline li:last-child{padding-bottom:0}
.tideline small{display:block;font-size:12px}
.tidehealth summary{cursor:pointer;color:var(--t2)}
.tidehealth details>:last-child{margin-top:8px}
@media (max-width:760px){.tidehealth-in{padding:16px 12px 32px}.tidehealth-in>[data-half]{grid-column:1/-1}}

.tidecheck details{color:var(--t2)}
.tidecheck summary{cursor:pointer}
.tidecheck code{font-family:var(--font-mono,ui-monospace,Consolas,monospace);font-size:12px;overflow-wrap:anywhere}
.tidecheck-missed{list-style:none;margin:8px 0;padding:0;display:grid;gap:8px}
.tidecheck-missed li{display:grid;gap:2px}
.tidecheck-missed code:last-child{color:var(--t1);background:color-mix(in srgb,var(--warn) 20%,transparent);border-radius:4px;padding:0 4px;margin:0 -4px}
@media (max-width:520px){.tidecheck-points li{flex-wrap:wrap}.tidecheck-points small{flex:1 0 calc(100% - 23px);max-width:calc(100% - 23px);margin-left:23px}}
@media (prefers-reduced-motion:reduce){.tidecheck-spin,.tidesteps i[data-now]{animation:none}.tidecheck-turn{transition:none}}
@media (forced-colors:active){.tidepips i,.tidebar i,.tidemeter i,.tidesteps i[data-on],.tidestarts i{background:CanvasText}.tidebar,.tidemeter,.tidesteps i,.tidemap li{border:1px solid CanvasText}}`;

const STATES = {
  asking: ['busy', 'Waiting for your answer', 'spin'], checking: ['busy', 'Checking', 'spin'], fixing: ['busy', 'Fixing', 'spin'],
  writing: ['busy', 'Writing tests', 'spin'], passed: ['good', 'Passed', 'tick'], partly: ['warn', 'Partly checked', 'half'], failed: ['bad', 'Failed', 'cross'],
  unverified: ['plain', 'Not verified', 'dash'], paused: ['warn', 'Paused', 'pause'], interrupted: ['warn', 'Interrupted', 'pause'],
};
const SHAPES = { flag: 'M4 14V2.5M4 3h8l-2 2.7 2 2.8H4', look: 'M1.8 8S4 3.8 8 3.8 14.2 8 14.2 8 12 12.2 8 12.2 1.8 8 1.8 8zM8 6.6v2.8M6.6 8h2.8', tick: 'M3.5 8.5l3 3 6-7', cross: 'M4 4l8 8M12 4l-8 8', dash: 'M4 8h8', pause: 'M6 4v8M10 4v8', half: 'M8 3v6M8 12v.5', down: 'M4 6.2l4 4 4-4', tools: 'M9.9 4.1a.7.7 0 0 0 0 .95l1.05 1.05a.7.7 0 0 0 .95 0l2.1-2.1a3.8 3.8 0 0 1-5.05 5.05L4.6 13.4a1.42 1.42 0 0 1-2-2l4.35-4.35A3.8 3.8 0 0 1 12 2z' };
const Icon = ({ kind, size = 16, thin = 2, className }) => h('svg', { width: size, height: size, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', strokeWidth: thin, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true, className }, h('path', { d: SHAPES[kind] }));
const RESULT = { passed: 'Passed', failed: 'Failed', missing: 'Could not start', timeout: 'Took too long', stopped: 'Stopped' };
const time = ms => ms < 1000 ? 'under 1 s' : ms < 60e3 ? `${Math.round(ms / 1000)} s` : `${Math.floor(ms / 60e3)} min ${Math.round(ms % 60e3 / 1000)} s`;
const short = ms => ms < 60e3 ? `${Math.max(1, Math.round(ms / 1000))} s` : `${Math.round(ms / 60e3)} min`;
const many = (n, one) => `${n} ${one}${n === 1 ? '' : one.endsWith('x') ? 'es' : 's'}`;
const thousand = n => n >= 1000 ? `${(n / 1000).toFixed(n < 9950 ? 1 : 0)}k` : String(n);
const url = path => new URL('dsh-tidecheck/' + path, document.baseURI);
const post = async (path, body) => {
  try { const r = await fetch(url(path), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }); return r.ok ? '' : (await r.json().catch(() => ({}))).error || 'That did not work.'; }
  catch { return 'DeepSeek Harness did not answer.'; }
};

// The small graphics. Each one stands next to the same facts in words, so none of them depends on colour alone.
function Ring({ ok = 0, bad = 0, icon, size = 24 }) {
  const all = ok + bad, r = 9.5, round = 2 * Math.PI * r, gap = ok && bad ? 2 : 0, busy = icon === 'spin';
  const arc = (part, from, color) => part > 0 && h('circle', { cx: 12, cy: 12, r, style: { stroke: color }, strokeDasharray: `${Math.max(1, part / all * round - gap)} ${round}`, transform: `rotate(${-90 + from / all * 360} 12 12)` });
  return h('svg', { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', strokeWidth: 2.6, 'aria-hidden': true },
    h('circle', { cx: 12, cy: 12, r, style: { stroke: all || busy ? 'var(--track)' : 'var(--tc)' } }), arc(ok, 0, 'var(--good)'), arc(bad, ok, 'var(--bad)'),
    busy ? h('circle', { className: 'tidecheck-spin', cx: 12, cy: 12, r, style: { stroke: 'var(--tc)' }, strokeLinecap: 'round', strokeDasharray: `15 ${round}` })
      : h('path', { d: SHAPES[icon], transform: 'translate(6.4 6.4) scale(.7)', style: { stroke: 'var(--tc)' }, strokeWidth: 2.7, strokeLinecap: 'round', strokeLinejoin: 'round' }));
}
const Bar = ({ share, bad = 0 }) => h('span', { className: 'tidebar', 'aria-hidden': true }, share > 0 && h('i', { style: { width: share * 100 + '%' } }), bad > 0 && h('i', { 'data-bad': true, style: { width: bad * 100 + '%' } }));
// One square for each thing, or a bar when there are many.
const Pips = ({ on, bad = 0, all }) => h('span', { className: 'tidepips', 'aria-hidden': true }, all > 14 ? h(Bar, { share: on / all, bad: bad / all })
  : Array.from({ length: all }, (_, i) => h('i', { key: i, 'data-off': i >= on + bad || undefined, 'data-bad': i >= on && i < on + bad || undefined })));
const Tile = ({ graphic, value, caption, tone, title }) => h('div', { className: 'tidecheck-tile', 'data-tone': tone, title }, graphic, h('div', null, h('b', null, value), h('small', null, caption)));
const spent = u => [many(u.steps, 'step'), u.dollars > 0 && (u.dollars < .01 ? 'under $0.01' : `about $${u.dollars.toFixed(2)}`)].filter(Boolean).join(' · ');
const limits = u => `${Math.round(u.share * 100)}% of this task's limits used. TideCheck pauses a task at 100%.`;

// How many tests passed and failed, over all checks. A check without numbers, such as a build, counts as one.
const found = (text, word) => Number(text?.match(new RegExp(`(\\d+) ${word}`))?.[1] ?? 0);
const tally = results => results.reduce((sum, r) => {
  const ok = found(r.summary, 'passed'), bad = found(r.summary, 'failed');
  return r.status === 'passed' ? { ok: sum.ok + (ok || 1), bad: sum.bad } : { ok: sum.ok + ok, bad: sum.bad + (bad || 1) };
}, { ok: 0, bad: 0 });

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
  const [tone, word, icon] = STATES[stale ? 'unverified' : card.state], working = tone === 'busy';
  const act = async action => { setBusy(true); setProblem(await post('act', { session: sessionId, turn: number, action })); await new Promise(f => setTimeout(f, 300)); await load(); setBusy(false); };

  const results = working ? [] : card.results ?? [], points = working ? [] : card.points ?? [], weak = card.weak ?? [], starter = working ? undefined : card.starter, page = working ? undefined : card.page, own = !!starter || !!page?.own;
  const tested = points.filter(p => p.state === 'tested').length, left = points.length - tested, { ok, bad } = tally(results), all = ok + bad;
  const what = results.length && results.every(r => /^test\b/.test(r.id)) ? 'test' : 'check', idle = !working && !open;
  const cut = card.state === 'interrupted', paused = card.state === 'paused' || !!card.paused || cut;
  const mustLook = weak.length > 0 && !card.accepted && card.state === 'partly', total = results.reduce((n, r) => n + r.ms, 0);
  const expanded = shown ?? (tone === 'bad' || tone === 'warn' || tone === 'plain' && points.length > 0 || paused && !working);
  const note = stale ? 'The checks were interrupted.' : cut ? 'DeepSeek Harness closed before this task was finished.' : card.note;
  // The harder tests: small mistakes put into a copy of the code, and answers that were worked out without seeing it.
  const wrongs = working ? undefined : card.mistakes, missed = wrongs?.missed ?? [], answers = working ? [] : card.opinion?.items ?? [], doubts = answers.filter(e => e.verdict === 'no'), undecided = doubts.filter(e => !e.choice), rules = working ? undefined : card.opinion?.rules, strange = working ? [] : card.opinion?.strange ?? [], gaps = working ? [] : card.gaps ?? [], tried = rules ? rules.total - rules.missed.length : 0;
  // Never leave out silently that the second opinion is missing.
  const gap = working ? undefined : { late: 'not finished', error: 'not finished', none: 'nothing to compare' }[card.opinion?.state], some = answers.length > 0 ? ' Only some answers could be compared.' : '';
  const gapText = gap && { late: `Second opinion: not finished in 4 minutes.${some} The request may still have cost a little, which is not counted here.`, error: `Second opinion: not finished, because the AI did not answer.${some} The request may still have cost a little, which is not counted here.`, none: 'Second opinion: the AI gave no answers that could be compared with the code.' }[card.opinion.state];
  const agreed = answers.length - doubts.filter(e => e.choice !== 'code').length;
  const line = [note, all > 0 && (bad ? `${bad} of ${many(all, what)} failed` : `${many(all, what)} passed`), points.length > 0 && `${tested} of ${many(points.length, 'point')} covered`, undecided.length > 0 && `${many(undecided.length, 'answer')} to decide`, gap && `second opinion ${gap}`, rules?.missed.length > 0 && `${tried} of ${many(rules.total, 'rule')} tried`, strange.length > 0 && 'unusual input', card.state === 'passed' && card.fixes > 0 && `after ${many(card.fixes, 'fix')}`].filter(Boolean).join(' · ');
  const label = card.state === 'fixing' ? `Fixing, try ${card.fixes} of ${card.maxFixes}` : working && !stale && card.doing || word;
  // One plain sentence: what the user can do now.
  const next = cut ? newest && 'Next: press Continue. DeepSeek looks at the files first, so it does not repeat work.' : paused ? newest && 'Next: press Continue, or write what should change.'
    : card.state === 'failed' ? (doubts.some(e => e.choice === 'other') ? 'Next: ask DeepSeek to correct the answer you chose.' : 'Next: read the output, then tell DeepSeek what you expect.') : undecided.length ? 'Next: work out the open answer yourself, then press Decide.' : mustLook ? 'Next: make sure these test changes are right before you accept them.'
    : card.state === 'partly' && page?.untried ? 'Next: open the page and try it yourself.'
    : card.state === 'partly' && own ? `Next: ${left ? `${left === 1 ? 'check the point' : `check the ${left} points`} marked with an eye yourself, then` : 'if these tests fit your task,'} accept the tests. DeepSeek wrote them, so they are weaker proof than yours.` : '';
  const more = results.length > 0 || answers.length > 0 || points.length > 0 || weak.length > 0 || paused || !!note;
  // Several checks, or one that did not pass, are listed one by one.
  const runs = results.filter(r => r.status !== 'passed' || results.length > 1), tries = Math.max(card.fixes ?? 0, card.maxFixes ?? 0);
  return h('section', { className: 'tidecheck', 'data-tone': tone, 'data-state': card.state, 'aria-label': 'TideCheck result' },
    h('div', { className: 'tidecheck-bar' }, h('button', { type: 'button', className: 'tidecheck-head', 'aria-expanded': more ? expanded : undefined, disabled: !more, onClick: () => setShown(!expanded) },
      h(Ring, { ok, bad, icon }), h('span', { className: 'tidecheck-word', role: 'status' }, label),
      h('span', { className: 'tidecheck-sum' }, expanded ? '' : line), !expanded && points.length > 0 && h('span', { 'data-tone': 'good', style: { flex: 'none' } }, h(Pips, { on: tested, all: points.length })),
      total > 0 && h('span', { className: 'tidecheck-time' }, time(total)), more && h(Icon, { kind: 'down', size: 14, thin: 1.6, className: 'tidecheck-turn' }))),
    expanded && h('div', { className: 'tidecheck-in' },
      note && h('p', null, note),
      !working && (all > 0 || points.length > 0 || card.used) && h('div', { className: 'tidecheck-tiles' },
        all > 0 && h(Tile, { tone: 'good', graphic: h(Pips, { on: ok, bad, all }), value: `${ok} of ${all}`, caption: `${what}s passed` }),
        points.length > 0 && h(Tile, { tone: 'good', graphic: h(Pips, { on: tested, all: points.length }), value: `${tested} of ${points.length}`, caption: 'points covered by a test' }),
        wrongs?.state === 'done' && h(Tile, { tone: wrongs.noticed < wrongs.total * .7 ? 'warn' : 'good', graphic: h(Pips, { on: wrongs.noticed, all: wrongs.total }), value: `${wrongs.noticed} of ${wrongs.total}`, caption: 'small mistakes noticed', title: 'TideCheck put small mistakes into a copy of the code, one at a time, and ran the tests each time.' }),
        answers.length > 0 && h(Tile, { tone: agreed < answers.length ? 'warn' : 'good', graphic: h(Pips, { on: agreed, all: answers.length }), value: `${agreed} of ${answers.length}`, caption: rules ? `answers agree · ${tried} of ${many(rules.total, 'rule')} tried` : 'answers agree', title: 'A second AI request worked out answers without seeing the code. TideCheck compared them with what the code gives.' }),
        gap && !answers.length && h(Tile, { tone: 'plain', graphic: h(Pips, { on: 0, all: 1 }), value: gap[0].toUpperCase() + gap.slice(1), caption: 'second opinion', title: gapText }),
        starter && wrongs?.state !== 'done' && h(Tile, { tone: 'good', graphic: h(Pips, { on: starter.noticed ?? 0, all: starter.total || 1 }), value: starter.total ? `${starter.noticed} of ${starter.total}` : 'Unknown', caption: 'tests notice empty code', title: starter.total ? 'TideCheck ran the tests on an empty version of the code. Good tests fail there.' : 'TideCheck could not find out whether these tests would notice a mistake.' }),
        card.fixes > 0 && h(Tile, { tone: 'plain', graphic: h(Pips, { on: card.fixes, all: tries }), value: `${card.fixes} of ${tries}`, caption: 'fixes tried' }),
        card.used && h(Tile, { tone: card.used.share >= .8 ? 'warn' : 'busy', graphic: h('span', { className: 'tidepips' }, h(Bar, { share: card.used.share })), value: short(card.used.ms), caption: spent(card.used), title: limits(card.used) })),
      runs.map(r => h('div', { className: 'tidecheck-run', key: r.id }, h('span', null, r.label), h('span', null, r.summary || RESULT[r.status], r.older && ' (it already failed this way before this task)'),
        r.status !== 'passed' && r.output && h('pre', { tabIndex: 0, 'aria-label': `Output of ${r.label}` }, r.output))),
      points.length > 0 && h('ul', { className: 'tidecheck-points', 'aria-label': 'What done means' }, points.map((p, i) => {
        const yes = p.state === 'tested', names = p.tests ?? (p.test ? [p.test] : []), about = p.whole ? 'All tests that TideCheck ran have passed.' : yes ? `Passing ${names.length > 1 ? 'tests' : 'test'}: ${names.join(', ')}` : p.parts ? `${names.length} ${names.length > 1 ? 'tests' : 'test'} for ${p.parts} things. Look yourself.` : p.easy ? 'Its test passes even when nothing works. Look yourself.' : names.length ? 'No passing test yet. Look yourself.' : 'No test. Look yourself.';
        return h('li', { key: i, 'data-tone': yes ? 'good' : 'plain' }, h(Icon, { kind: yes ? 'tick' : 'look' }), h('span', null, p.text), h('small', { title: p.parts ? `${about} ${names.join(', ')}` : about }, about));
      })),
      page?.tests.length > 0 && h('details', { open: page.tests.some(t => !t.ok || t.easy) || undefined }, h('summary', null, `What TideCheck did on the page (${page.tests.length})${page.dollars ? `, page tests cost about ${Number((page.dollars * 100).toFixed(1)) || 'under 0.1'} cents` : ''}`), h('ul', { className: 'tidecheck-points', 'aria-label': 'Page tests' }, page.tests.map((t, i) => h('li', { key: i, 'data-tone': t.ok ? t.easy ? 'warn' : 'good' : 'bad' }, h(Icon, { kind: t.ok ? t.easy ? 'look' : 'tick' : 'cross' }), h('span', null, t.name), h('small', { title: t.text }, t.easy ? 'Also passes when nothing is clicked. Look yourself.' : t.text))))),
      rules?.missed.length > 0 && h('div', null, h('p', null, 'Rules that the second opinion did not try:'), h('ul', { className: 'tidecheck-points', 'aria-label': 'Rules that were not tried' }, rules.missed.map((m, i) => h('li', { key: i, 'data-tone': 'plain' }, h(Icon, { kind: 'dash' }), h('span', null, m.text), h('small', null, m.cannot ? 'Cannot be tried this way' : 'Not tried'))))),
      strange.length > 0 && h('div', null, h('p', null, 'Unusual input, only as a warning. If this can happen to you, ask DeepSeek to handle it:'), h('ul', { className: 'tidecheck-points', 'aria-label': 'Unusual input' }, strange.map((e, i) => h('li', { key: i, 'data-tone': 'warn' }, h(Icon, { kind: 'half' }), h('span', null, h('code', null, e.call), ' ' + e.says + '.')))), card.opinion.moreStrange > 0 && h('p', null, `${card.opinion.moreStrange} more not shown here.`)),
      gaps.length > 0 && h('details', null, h('summary', null, `Not tried by TideCheck (${gaps.length}). Look at these yourself`), h('ul', { className: 'tidecheck-points', 'aria-label': 'Not tried by TideCheck' }, gaps.map((g, i) => h('li', { key: i, 'data-tone': 'plain' }, h(Icon, { kind: 'dash' }), h('span', null, h('code', null, g.what)), h('small', null, g.why))))),
      doubts.length > 0 && h('ul', { className: 'tidecheck-points', 'aria-label': 'Answers that differed' }, doubts.map((e, i) => h('li', { key: i, 'data-tone': e.choice === 'code' ? 'good' : e.choice ? 'bad' : 'warn' }, h(Icon, { kind: e.choice === 'code' ? 'tick' : e.choice ? 'cross' : 'look' }),
        h('span', null, h('code', null, e.call), ` The code gives ${e.code}, ${e.twin ? 'with the normal file' : 'the second opinion'} ${e.other}.`), h('small', { title: e.why }, e.choice === 'code' ? 'You chose the code' : e.choice ? e.twin ? 'You want it to work' : 'You chose the second opinion' : 'Not decided')))),
      missed.length > 0 && h('details', null, h('summary', null, `Mistakes that no test noticed (${wrongs.total - wrongs.noticed})`), h('ul', { className: 'tidecheck-missed' }, missed.map((m, i) => h('li', { key: i }, h('small', null, `${m.file}, line ${m.line}`), h('code', null, m.before), h('code', null, m.after)))),
        h('p', null, `The first line is the real code, the second one the mistake. ${wrongs.total - wrongs.noticed > missed.length ? `These are the first ${missed.length}. ` : ''}Some of them may make no real difference.`)),
      wrongs?.state === 'skipped' && h('p', null, 'No mistake test here: this code can delete files, start programs or use the internet, so TideCheck does not try wrong versions of it.'),
      gapText && h('p', null, gapText),
      card.left && h('p', null, card.left),
      weak.length > 0 && h('p', null, `Tests that now check less${card.accepted ? ' (you accepted this)' : ''}: `, weak.map(w => `${w.file} (${w.why})`).join(', ')),
      card.paused && h('p', null, 'The task itself is still paused. ' + card.paused),
      idle && h('div', { className: 'tidecheck-foot' }, h('p', null, next),
        paused && newest && h('button', { type: 'button', 'data-main': true, disabled: busy, onClick: () => act('continue') }, 'Continue'),
        (mustLook || card.state === 'partly' && own) && h('button', { type: 'button', 'data-main': undecided.length ? undefined : true, disabled: busy, onClick: () => act('accept') }, mustLook ? 'Accept the test changes' : 'Accept these tests'),
        h('button', { type: 'button', 'data-main': undecided.length > 0 && !mustLook || undefined, disabled: busy, onClick: () => act('run') }, undecided.length ? 'Decide' : card.state === 'paused' || !results.length ? 'Run checks' : 'Run again'))),
    problem && h('div', { className: 'tidecheck-in' }, h('p', { role: 'alert' }, problem)));
}

// Above the message box while DeepSeek works: what "done" means for this task, and how much of the limits it used.
function PointsDock({ sessionId }) {
  const [data, setData] = React.useState(null), [open, setOpen] = React.useState(false), [draft, setDraft] = React.useState(null), [problem, setProblem] = React.useState(''), [busy, setBusy] = React.useState(false);
  const load = React.useCallback(async () => { try { const r = await fetch(url('points') + '?session=' + encodeURIComponent(sessionId)); if (r.ok) setData(await r.json()); } catch {} }, [sessionId]);
  React.useEffect(() => { let live = true, timer; const tick = async () => { if (!document.hidden) await load(); if (live) timer = setTimeout(tick, 2500); }; tick(); return () => { live = false; clearTimeout(timer); }; }, [load]);
  if (!draft && (!data?.running || !data.points.length)) return null;
  const send = async points => { setBusy(true); const error = await post('act', { action: 'points', session: sessionId, points }); setBusy(false); setProblem(error); if (!error) { setDraft(null); await load(); } };
  const change = (i, v) => setDraft(draft.map((t, n) => n === i ? v : t)), used = data?.used;
  return h('section', { className: 'tidecheck tidecheck-dock', 'aria-label': 'What done means' },
    h('div', { className: 'tidecheck-bar' },
      h('button', { type: 'button', className: 'tidecheck-head', 'aria-expanded': open || !!draft, onClick: () => { if (!draft) setOpen(!open); } }, h(Icon, { kind: 'flag' }), h('span', { className: 'tidecheck-title' }, '"Done" means'),
        used && h('span', { className: 'tidecheck-time', title: limits(used) }, h('span', { className: 'tidemeter', 'data-tone': used.share >= .8 ? 'warn' : 'busy', 'aria-hidden': true }, h('i', { style: { width: Math.max(4, used.share * 100) + '%' } })), ` ${short(used.ms)}`),
        h('span', { className: 'tidecheck-sum' }, draft || open ? many((draft ?? data.points).length, 'point') + (data?.edited ? ', changed by you' : '') : data.points.map(p => p.text).join(' · ')),
        h(Icon, { kind: 'down', size: 14, thin: 1.6, className: 'tidecheck-turn' })),
      open && !draft && h('button', { type: 'button', className: 'tidecheck-mini', onClick: () => setDraft(data.points.map(p => p.text)) }, 'Change'),
      open && !draft && h('button', { type: 'button', className: 'tidecheck-mini', disabled: busy, onClick: () => send([]) }, 'Skip points')),
    draft ? h('form', { className: 'tidecheck-in tidecheck-edit', onSubmit: e => { e.preventDefault(); send(draft.filter(t => t.trim())); } },
        draft.map((t, i) => h('input', { key: i, value: t, maxLength: 200, 'aria-label': `Point ${i + 1}`, autoFocus: i === 0, onChange: e => change(i, e.target.value) })),
        h('div', { className: 'tidecheck-foot' }, h('button', { type: 'submit', 'data-main': true, disabled: busy || !draft.some(t => t.trim()) }, 'Save'), draft.length < 5 && h('button', { type: 'button', onClick: () => setDraft([...draft, '']) }, 'Add a point'), h('button', { type: 'button', onClick: () => { setDraft(null); setProblem(''); } }, 'Cancel')))
      : open && h('div', { className: 'tidecheck-in' }, h('ul', { className: 'tidecheck-points' }, data.points.map((p, i) => h('li', { key: i }, h('b', { className: 'tidecheck-no', 'aria-hidden': true }, i + 1), h('span', null, p.text))))),
    problem && h('div', { className: 'tidecheck-in' }, h('p', { role: 'alert' }, problem)));
}

// On the new-chat screen: which tools DeepSeek gets in this chat.
const useFocus = session => {
  const [data, setData] = React.useState(null);
  const load = React.useCallback(async () => { try { const r = await fetch(url('focus') + (session ? '?session=' + encodeURIComponent(session) : '')); if (r.ok) setData(await r.json()); } catch {} }, [session]);
  React.useEffect(() => { load(); }, [load]);
  return [data?.sets ? data : null, load];
};
const saves = s => s.count ? `Hides ${many(s.count, 'tool')}: ${s.hides}` : 'DeepSeek can use everything';
const size = (data, s) => ({ share: data.tokens ? (data.tokens - s.tokens) / data.tokens : 1, text: `${thousand(data.tokens - s.tokens)} tokens` });
function FocusPick({ sessionId }) {
  const [data, load] = useFocus(sessionId), [open, setOpen] = React.useState(false), button = React.useRef(null), menu = React.useRef(null), ready = !!data && !data.fixed;
  // The browser's own popover closes on Escape and on a click elsewhere, and nothing on the page can cut it off.
  React.useEffect(() => {
    const m = menu.current, b = button.current; if (!m || !b) return; b.popoverTargetElement = m;
    const before = e => {
      if (e.newState !== 'open') return;
      const r = b.getBoundingClientRect(), below = innerHeight - r.bottom, up = below < 340 && r.top > below;
      Object.assign(m.style, { left: Math.max(8, Math.min(r.left, innerWidth - 348)) + 'px', top: up ? 'auto' : r.bottom + 6 + 'px', bottom: up ? innerHeight - r.top + 6 + 'px' : 'auto', maxHeight: Math.max(120, (up ? r.top : below) - 14) + 'px' });
    };
    const after = e => { setOpen(e.newState === 'open'); if (e.newState === 'open') m.querySelector('[aria-checked=true]')?.focus(); };
    m.addEventListener('beforetoggle', before); m.addEventListener('toggle', after);
    return () => { m.removeEventListener('beforetoggle', before); m.removeEventListener('toggle', after); };
  }, [ready]);
  if (!ready) return null;
  const now = data.sets.find(s => s.id === data.set);
  const move = e => {
    const step = { ArrowDown: 1, ArrowUp: -1, Home: 'first', End: 'last' }[e.key]; if (!step) return; e.preventDefault();
    const all = [...menu.current.querySelectorAll('button')], at = all.indexOf(document.activeElement);
    all[step === 'first' ? 0 : step === 'last' ? all.length - 1 : (at + step + all.length) % all.length].focus();
  };
  const choose = async set => { menu.current?.hidePopover(); button.current?.focus(); await post('choose', { session: sessionId, set }); await load(); };
  return h(React.Fragment, null,
    h('button', { ref: button, type: 'button', className: 'tidepick', 'aria-haspopup': 'menu', 'aria-expanded': open, title: `Tools for this chat. ${saves(now)}` }, h(Icon, { kind: 'tools', thin: 1.25 }), h('span', null, now.label), h(Icon, { kind: 'down', size: 14, thin: 1.4 })),
    h('div', { ref: menu, className: 'tidemenu', popover: 'auto', role: 'menu', 'aria-label': 'Tools for this chat', onKeyDown: move },
      data.sets.map(s => { const z = size(data, s); return h('button', { key: s.id, type: 'button', role: 'menuitemradio', 'aria-checked': s.id === data.set, onClick: () => choose(s.id) },
        s.id === data.set ? h(Icon, { kind: 'tick', size: 14 }) : h('span'), h('span', { className: 'tideset-name' }, s.label), h('span', { className: 'tideset-size' }, z.text), h('span', { style: { display: 'contents', '--tc': 'var(--busy)' } }, h(Bar, { share: z.share })), h('small', null, saves(s))); }),
      h('p', { role: 'none' }, 'Fewer tools means less for DeepSeek to read. Nothing is uninstalled.')));
}
function FocusSection() {
  const [data, load] = useFocus(); if (!data) return null;
  return h('section', { 'aria-label': 'Tools for new chats', 'data-half': true }, h('h2', null, 'Tools for new chats'),
    h('fieldset', { className: 'tidesets', 'aria-label': 'Standard set', 'data-tone': 'busy' }, data.sets.map(s => { const z = size(data, s); return h('label', { key: s.id, className: 'tideset', title: saves(s) },
      h('input', { type: 'radio', name: 'tidecheck-set', checked: s.id === data.standard, onChange: async () => { await post('choose', { standard: s.id }); await load(); } }), h('span', { className: 'tideset-name' }, s.label), h('span', { className: 'tideset-size' }, z.text), h(Bar, { share: z.share })); })),
    h('p', { className: 'tidehealth-soft', role: 'status' }, saves(data.sets.find(s => s.id === data.standard)) + '. You can still choose for each chat.'));
}

// Folders where the user chose "Always allow and run".
function AlwaysSection({ list, reload }) {
  const [problem, setProblem] = React.useState(''); if (!list?.length) return null;
  return h('section', { 'aria-label': 'Runs without asking' }, h('h2', null, 'Runs without asking'),
    h('p', { className: 'tidehealth-soft' }, 'You chose "Always allow and run" for these folders.'),
    h('ul', null, list.map(v => h('li', { className: 'tidehealth-item', key: v.folder }, h('b', { style: { overflowWrap: 'anywhere' } }, v.folder), h('span', { className: 'tidehealth-soft' }, `Since ${ago(v.at)}`),
      h('button', { type: 'button', className: 'tidehealth-act', 'data-small': true, 'aria-label': `Ask again in ${v.folder}`, onClick: async () => { setProblem(await post('ask-again', { folder: v.folder })); await reload(); } }, 'Ask again')))),
    problem && h('p', { className: 'tidehealth-soft', role: 'alert' }, problem));
}

// The Health page.
const PAGE = 'dsh-tidecheck-health', SNAPSHOTS = 'dsh-undo-snapshots';
const Pulse = ({ size = 18 }) => h('svg', { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true }, h('path', { d: 'M3 12h4l2.5-6 4.5 12 2.5-6H21' }));
const ago = at => { const m = Math.round((Date.now() - at) / 60e3); return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : m < 2880 ? 'yesterday' : `${Math.round(m / 1440)} days ago`; };
const TONES = { safe: ['good', 'tick'], slower: ['warn', 'half'], broken: ['bad', 'cross'], untested: ['plain', 'dash'] };

function Starts({ list }) {
  if (list.length < 2) return null; const top = Math.max(...list.map(s => s.ms));
  return h('span', { className: 'tidestarts', role: 'img', 'aria-label': `The last ${list.length} starts took ${list.map(s => time(s.ms)).join(', ')}` }, list.map((s, i) => h('i', { key: i, title: `${time(s.ms)}, ${ago(s.at)}`, style: { height: Math.max(2, s.ms / top * 16) + 'px' } })));
}
// Says so only when the last start took clearly longer than the ones before.
const slow = list => { const old = list.slice(0, -1).map(s => s.ms).sort((a, b) => a - b), usual = old[Math.floor(old.length / 2)], last = list.at(-1)?.ms; return old.length >= 4 && last > usual * 1.5 && last - usual > 3000 ? `The last start took longer than usual (about ${time(usual)}). ` : ''; };

function Rehearsal({ data, plugins, wanted, reload }) {
  const [pick, setPick] = React.useState(''), [text, setText] = React.useState(''), [problem, setProblem] = React.useState(''), [busy, setBusy] = React.useState(false);
  const field = React.useRef(null), names = Object.keys(plugins).sort();
  React.useEffect(() => { if (wanted?.name) { setPick(wanted.name); setText(''); setProblem(''); field.current?.focus(); } }, [wanted]);
  const other = pick === '*', running = data?.running, result = data?.result;
  const send = async body => { setBusy(true); setProblem(await post('rehearse', body)); await reload(); setBusy(false); };
  const [tone, icon] = TONES[result?.state] ?? [];
  return h('section', { 'aria-label': 'Try an update first' },
    h('h2', null, 'Try an update first'),
    running
      ? h('div', { style: { display: 'grid', gap: 8 }, 'data-tone': 'busy' },
          h('div', { className: 'tidesteps', 'aria-hidden': true }, data.steps.map((s, i) => h('i', { key: s, title: s, 'data-on': i < data.step || undefined, 'data-now': i === data.step || undefined }))),
          h('div', { className: 'tidehealth-hero' }, h('div', null, h('p', { role: 'status' }, `${data.steps[data.step]} (step ${data.step + 1} of ${data.steps.length})`), h('p', { className: 'tidehealth-soft' }, `Trying ${data.spec}. You can keep working.`)),
            h('button', { type: 'button', className: 'tidehealth-act', disabled: busy, onClick: () => send({ action: 'stop' }) }, 'Stop')))
      : h(React.Fragment, null,
          h('p', { className: 'tidehealth-soft' }, 'Tests a plugin in a separate copy, with four pretend chats. Your setup stays as it is. Takes 1 to 4 minutes and no DeepSeek credit.'),
          h('form', { onSubmit: e => { e.preventDefault(); send(other ? { spec: text } : { plugin: pick }); } },
            h('label', null, 'Plugin', h('select', { ref: field, value: pick, onChange: e => { setPick(e.target.value); setProblem(''); } },
              h('option', { value: '' }, 'Choose a plugin'), h('option', { value: '*' }, 'Another plugin or a link'), names.map(n => h('option', { key: n, value: n }, `${n} (you have ${plugins[n]})`)))),
            other && h('label', null, 'Name or link', h('input', { value: text, onChange: e => setText(e.target.value), placeholder: 'dsh-context or https://github.com/name/plugin', spellCheck: false, autoComplete: 'off', maxLength: 300 })),
            h('button', { type: 'submit', className: 'tidehealth-act', disabled: busy || !pick || other && !text.trim() }, 'Try it in a copy')),
          h('p', { className: 'tidehealth-soft', style: { fontSize: 12 } }, 'The plugin\'s code runs on your PC during the test, as it would after installing. Only try plugins you trust.')),
    problem && h('p', { className: 'tidehealth-soft', role: 'alert' }, problem),
    !running && data?.stopped && h('p', { className: 'tidehealth-soft', role: 'status' }, 'Stopped. The copy was removed.'),
    !running && result && h('div', { className: 'tidehealth-item', 'data-tone': tone, 'data-result': result.state },
      h('p', { className: 'tidehealth-line', role: 'status' }, h(Icon, { kind: icon }), h('b', null, `${result.title}: ${result.plugin ?? data.spec}${result.to ? result.from && result.from !== result.to ? ` ${result.from} → ${result.to}` : ` ${result.to}` : ''}`)),
      h('ul', { style: { gap: 3 } }, result.points.map((p, i) => h('li', { key: i, className: 'tidehealth-soft' }, p))),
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
  const { failed, faults, changes, sinceGood, plugins, starts = [] } = data, down = new Set(failed.map(f => f.plugin)), old = faults.filter(f => !down.has(f.plugin));
  const names = new Set(old.map(f => f.plugin)), tone = failed.length ? 'bad' : old.length ? 'warn' : 'good', all = [...new Set([...Object.keys(plugins), ...[...down].filter(Boolean)])].sort();
  const headline = failed.length ? `${many(failed.length, 'plugin')} did not start` : old.length ? `Everything started, but ${many(names.size, 'plugin')} had an error` : 'Everything is working';
  const of = n => down.has(n) ? ['bad', 'did not start', 'cross'] : names.has(n) ? ['warn', 'had an error', 'half'] : ['good', 'works', 'tick'];
  const fine = all.filter(n => of(n)[0] === 'good').length;
  const row = (f, i, text) => h('li', { className: 'tidehealth-item', key: i }, h('b', null, f.plugin ?? 'A part of the app'), h('span', { className: 'tidehealth-soft' }, text),
    plugins[f.plugin] && data.canRehearse && h('button', { type: 'button', className: 'tidehealth-act', 'data-small': true, disabled: running, onClick: () => setWanted({ name: f.plugin }) }, 'Try its newest version'));
  const changed = list => h('ul', { className: 'tideline' }, list.map((c, i) => h('li', { key: i }, c.text, h('small', null, ago(c.at)))));
  return h('div', { className: 'tidehealth' }, h('div', { className: 'tidehealth-in' },
    h('h1', null, 'Health'),
    h('section', { 'data-tone': tone, 'data-health': tone, 'aria-label': 'Problems' },
      h('div', { className: 'tidehealth-hero' }, h(Ring, { ok: fine, bad: all.length - fine, icon: { good: 'tick', warn: 'half', bad: 'cross' }[tone], size: 46 }),
        h('div', null, h('h2', { role: 'status' }, headline), h('p', { className: 'tidehealth-soft' }, tone === 'good' ? 'No errors in the last 7 days.' : failed.length ? 'You can update a faulty plugin, or turn it off on the Plugins page.' : `${fine} of ${all.length} plugins had no errors in the last 7 days.`)),
        h('div', { className: 'tidehealth-facts' },
          h('div', null, h('span', null, h('b', null, time(data.startMs)), h(Starts, { list: starts })), h('small', null, 'last start')),
          h('div', null, h('b', null, Object.keys(plugins).length), h('small', null, 'plugins on')),
          h('div', null, h('b', null, data.tools ?? '–'), h('small', null, data.tools ? 'tools' : 'tools, after a chat')))),
      h('ul', { className: 'tidemap', 'aria-label': 'Your plugins' }, all.map(n => { const [t, text, icon] = of(n); return h('li', { key: n, 'data-tone': t, title: `${n} ${plugins[n] ?? ''}: ${text}`, 'aria-label': `${n}: ${text}` }, h(Icon, { kind: icon, thin: 2.4 })); })),
      slow(starts) && h('p', { className: 'tidehealth-soft' }, slow(starts) + 'If it stays like this, look at what changed below.'),
      (failed.length > 0 || old.length > 0) && h('ul', null, failed.map((f, i) => row(f, 'f' + i, f.text)), old.map((f, i) => row(f, 'o' + i, `${f.text} (${f.count > 1 ? f.count + ' times, last ' : ''}${ago(f.at)})`))),
      failed.length > 0 && sinceGood.length > 0 && h('div', { className: 'tidehealth-item' }, h('b', null, `Changed since everything last worked, ${ago(data.good)}`), h('ul', { style: { gap: 3 } }, sinceGood.map((t, i) => h('li', { key: i, className: 'tidehealth-soft' }, t)))),
      data.resting && h('p', { className: 'tidehealth-soft' }, `TideCheck itself had three faults today, so parts of this page rest until tomorrow. The last one: ${data.resting}`),
      open && plugins['dsh-undo-savepoint'] && failed.length > 0 && h('button', { type: 'button', className: 'tidehealth-act', 'data-small': true, onClick: () => open(SNAPSHOTS) }, 'Open Snapshot Manager')),
    data.canRehearse && h(Rehearsal, { data: data.rehearsal, plugins, wanted, reload: load }),
    h(AlwaysSection, { list: data.always, reload: load }),
    h(FocusSection),
    h('section', { 'aria-label': 'Recent changes', 'data-half': true }, h('h2', null, 'Recent changes'),
      changes.length ? changed(changes.slice(0, 4)) : h('p', { className: 'tidehealth-soft' }, 'Nothing has changed since TideCheck started watching.'),
      changes.length > 4 && h('details', null, h('summary', null, `Show ${Math.min(changes.length, 12) - 4} more`), changed(changes.slice(4, 12)))),
    data.atEnd.length > 1 && h('details', null, h('summary', null, `${data.atEnd.length} plugins act when a task ends`), h('p', { className: 'tidehealth-soft' }, `${data.atEnd.join(', ')}. If tasks do not end by themselves, look at these first.`))));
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
