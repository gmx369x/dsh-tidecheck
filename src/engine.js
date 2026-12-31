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
import { merge, clean, outcome, namesOf, foreign, openPoints, REMINDER } from './goals.js';
import { findPages, tryPages, wantsOffline } from './page.js';
import { edge } from './screen.js';
import { sourceOf, writeBrief, readPlan, needsRequest, reviewBrief, readReview, linked } from './writer.js';
import { kindOf, request, stronger, hollow, baseOf, inBase } from './starter.js';
import { extraBrief, extraRequest, placeFor, readExtra, tryExtra } from './extra.js';
import { languageOf, mistakeTest } from './mutate.js';
import { topicsOf, cases } from './situations.js';
import { twinAsks } from './files.js';
import { callable, answersOf, opinion, compare, callText, codeSays, otherSays } from './second.js';
import { probes, rowsOf, tryPrograms, gapsOf } from './blind.js';
import { isTest } from './watch.js';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

export const ALLOW = 'Allow and run', ALWAYS = 'Always allow and run', DENY = 'Not now', WRITE = 'Yes, write tests', NEVER = 'Never in this project', SOURCE = 'plugin:dsh-tidecheck';
export const UNSURE = 'Not sure';
// More things the user allows once for each project.
const HARDER = {
  page: { id: 'page', fingerprint: 'page-2', text: '**Web page:** opens your page in a hidden Microsoft Edge and tries its buttons, keys and mouse actions. A separate small AI request writes the tests. It reads your last messages and the page.' },
  mistakes: { id: 'mistakes', fingerprint: 'mistakes-1', text: '**Mistake test:** puts small mistakes into a temporary copy and runs the tests on it. Your files stay as they are.' },
  second: { id: 'second', fingerprint: 'second-2', text: '**Second opinion:** a separate AI request works out answers from your messages, without seeing the code inside your functions. For functions that read files, it also gets their description, and TideCheck makes small example files in the copy. TideCheck also tries unusual input and starts the program there. About 1 to 2 cents for each task.' },
};
const EVER = `**${ALWAYS}:** never asks again in this folder, also for new projects and changed commands. Undo it on the Health page.`;
const isOpen = e => e.verdict === 'no' && !e.choice, isWrong = e => e.verdict === 'no' && e.choice === 'other';
const YES = 'Yes, with the same result: ', NO = 'No, leave it: ';
const EACH = 3 * 60e3, TOTAL = 5 * 60e3, SAME = JSON.stringify;
const OFF = 'TideCheck had three problems, so it switched itself off for a day. Your chats are not affected.';
const cents = d => d < .001 ? 'less than 0.1 cents' : `${Number((d * 100).toFixed(1))} cents`;
const positive = (value, standard) => Number.isFinite(value) && value > 0 ? value : standard;

export function makeEngine({ dir, config = {}, now = Date.now, log = () => {}, ask, think, thinkMs = 4 * 60e3, browser = edge, tryPage = tryPages, subprocess, folder = s => s.header.cwd }) {
  const limits = { minutes: positive(config.minutes, 30), steps: positive(config.steps, 150), dollars: positive(config.dollars, 0.1), dollarsPro: positive(config.dollarsPro, 0.5) };
  const maxFixes = Number.isInteger(config.fixes) && config.fixes >= 0 ? Math.min(config.fixes, 5) : 2;
  const guard = makeGuard({ now, log }), store = makeStore(dir), chats = new Map();
  let queue = Promise.resolve(), told = false;
  // The price in the question comes from real tasks, never from a guess.
  const pagePrice = () => { const l = store.pageCosts(); return l.length ? ` In your last ${l.length === 1 ? 'web page task' : `${l.length} web page tasks`} this cost about ${cents(l.reduce((a, b) => a + b, 0) / l.length)}${l.length > 1 ? ' each' : ''}.` : ' It costs a little AI credit, and the result card shows how much.'; };
  const about = k => k.id === 'page' ? k.text + pagePrice() : k.text;

  // Only the main chat, never helpers that it starts.
  const mine = s => s?.header?.cwd && s.header.origin !== 'subagent' && !(s.header.delegationDepth > 0);
  const chat = s => { let c = chats.get(s.id); if (!c) chats.set(s.id, c = { task: undefined, denied: new Set() }); return c; };
  const save = (s, turn, card) => { if (turn !== undefined) store.card(s.id, turn, { ...card, at: now() }); return card; };

  // How much of its limits a task has used, for the small gauges on screen.
  // Only the time in which DeepSeek works counts: not a question to the user, and not the time between two answers.
  const worked = t => Math.max(0, now() - t.started - t.waited - (t.restAt ? now() - t.restAt : 0));
  const usage = c => { const t = c?.task; if (!t) return undefined; const ms = worked(t);
    return { ms, steps: t.steps, dollars: Number(t.dollars.toFixed(4)), share: Math.min(1, Math.max(ms / (limits.minutes * 60e3), t.steps / limits.steps, t.share)) }; };

  async function permission(agent, c, root, checks, where, signal, again, extras = []) {
    const known = () => checks.every(k => store.approved(root, k)), only = checks.length > 0 && known(), fresh = [...checks, ...extras].filter(k => !store.approved(root, k));
    if (!fresh.length) return true;
    // Without a yes to the harder tests, the checks that were allowed before still run.
    if (!again && fresh.some(k => c.denied.has(k.fingerprint))) return only;
    const back = waiting(agent);
    let answer;
    try {
      answer = await ask({
        agent, signal, options: [ALLOW, ALWAYS, DENY],
        question: only ? 'May TideCheck test this project harder?' : checks.length ? 'May TideCheck run this project\'s own checks?' : 'May TideCheck open and try your web page?',
        detail: (only ? [`Folder: ${root}`, '', ...extras.map(k => `- ${about(k)}`), '', 'You allowed this project\'s own checks before. They run either way.', '', EVER] : [`Folder: ${root}`, '', ...checks.map(k => `- **${k.kind}:** \`${k.command}\`${k.folder ? ` in the folder \`${k.folder.replaceAll('`', "'")}\`` : ''}${k.detail === k.command ? '' : `, which runs \`${k.detail.replaceAll('`', "'").slice(0, 300)}\``}`), ...extras.map(k => `- ${about(k)}`), '',
          checks.length ? `These programs can do anything you can do on this PC. **${ALLOW}** asks again if a command changes. ${EVER}` : EVER]).join('\n'),
      });
    } catch { answer = undefined; } finally { back(); }
    if (answer === ALWAYS) { store.always(root, now()); return true; }
    if (answer === ALLOW) {
      // Approve only what was shown: the files may have changed while the question was open.
      const current = await findChecks(root, where);
      if (!checks.every(k => current.some(n => n.id === k.id && n.fingerprint === k.fingerprint))) return false;
      store.approve(root, [...checks, ...extras]); return true;
    }
    if (answer === DENY) for (const k of fresh) c.denied.add(k.fingerprint);
    return only;
  }

  async function mayWrite(agent, root, base, signal) {
    const back = waiting(agent); let answer;
    try {
      answer = await ask({
        agent, signal, options: [WRITE, DENY, NEVER],
        question: 'This project has no tests. May DeepSeek write a few small ones?',
        detail: [`Folder: ${join(root, base)}`, '', 'Without tests, TideCheck cannot tell whether the work is right.',
          '- DeepSeek adds 3 to 8 small tests to the project, and a test command if there is none.', '- It uses a little AI credit, about as much as one fix.', '- TideCheck asks you again before it runs them.'].join('\n'),
      });
    } catch {} finally { back(); }
    if (answer === NEVER) store.starters(root, { never: [...store.starters(root).never, base] });
    return answer === WRITE;
  }

  const topicsFor = async (root, files, c) => topicsOf((c.words ?? []).join('\n'), (await Promise.all(files.slice(0, 6).map(f => readFile(join(root, f), 'utf8').catch(() => '')))).join('\n').slice(0, 60e3));

  // The user compares real answers. Nothing is decided without them.
  async function decideWith(agent, items, signal) {
    const back = waiting(agent), many = items.length > 1;
    try {
      const answers = await ask({ agent, signal, questions: items.map(e => ({
        ...(e.twin ? { question: twinAsks(e), options: [YES + otherSays(e), NO + codeSays(e), UNSURE] } : { question: `${callText(e)}: which answer is right?`, options: [`The code: ${codeSays(e)}`, `The second opinion: ${otherSays(e)}`, UNSURE] }),
        detail: [e.why, e.twin ? `Now the code gives ${codeSays(e)}. TideCheck tried this in a copy: ${callText(e)}.` : `The second opinion worked this out twice from your messages, without seeing the code. It can be wrong too, so trust your own sum${many ? 's' : ''}.`].filter(Boolean).join('\n\n'),
      })) });
      items.forEach((e, i) => { const a = answers?.[i]; e.asked = true; if (typeof a === 'string') e.choice = a.startsWith('The code: ') || a.startsWith(NO) ? 'code' : a.startsWith('The second opinion: ') || a.startsWith(YES) ? 'other' : undefined; });
    } catch {} finally { back(); }
  }

  // A small AI request apart from the chat, with its own time limit. Gives the text, or nothing.
  async function askApart(s, task, brief, stop, what = 'page') {
    const ms = 2 * 60e3;
    const limit = AbortSignal.timeout(ms), signal = AbortSignal.any([stop, limit]), over = new Promise((_, no) => signal.addEventListener('abort', () => no(new Error(limit.aborted ? 'not finished in time' : 'stopped')), { once: true })); over.catch(() => {});
    try {
      const r = await Promise.race([think({ session: s, ...brief, signal }), over]), had = task.dollars;
      if (r?.usage) { spend(task, { input: r.usage.inputTokens, cached: r.usage.cacheReadTokens, output: r.usage.outputTokens }, r.model, new Date(now()), limits); if (what === 'page') task.pageCost = (task.pageCost ?? 0) + task.dollars - had; }
      return r?.failed ? undefined : r?.text;
    } catch (error) { log(`TideCheck ${what} tests: ${error?.message ?? error}`); return undefined; }
  }

  // Everything beyond "the tests pass": would they notice a mistake, and are the answers right?
  async function harder({ agent, c, root, run, functions, may, stop, say, dir, strip }) {
    const task = c.task, s = agent.session, found = {}, sources = task.scope, one = (k, cwd, ms = 60e3) => runCheck(subprocess, k, { cwd, timeoutMs: ms, signal: stop });
    const shifted = run.map(k => ({ ...k, folder: strip(k.folder) }));
    if (may('mistakes') || may('second')) say('Testing harder');
    await Promise.all([
      may('mistakes') && sources.length && inLine(() => mistakeTest({ root: dir, sources: sources.map(strip), checks: shifted, run: one, signal: stop }), stop).then(m => { if (m?.state === 'done' || m?.state === 'skipped') { const { raw, ...rest } = m; found.mistakes = { ...rest, missed: m.missed?.slice(0, 12) }; task.missed = raw; } }),
      may('second') && (async () => {
        const answers = list => answersOf({ root: dir, examples: list, run: one });
        if (!task.opinion) {
          if (!functions.length || (c.words ?? []).join('').length < 20) return;
          const limit = AbortSignal.timeout(thinkMs), end = AbortSignal.any([stop, limit]), over = new Promise((_, no) => end.addEventListener('abort', () => no(new Error(limit.aborted ? 'not finished in time' : 'stopped')), { once: true })); over.catch(() => {});
          let state;
          const list = await opinion({ words: c.words, functions, answers, signal: stop, points: (store.points(s.id)?.points ?? []).map(p => p.text), money: topicsOf((c.words ?? []).join('\n')).includes('money'), cases: cases(topicsOf((c.words ?? []).join('\n')).filter(t => !['money', 'files', 'web'].includes(t))), think: async b => {
            const r = await Promise.race([think({ session: s, ...b, signal: end }), over]); if (r?.usage) spend(task, { input: r.usage.inputTokens, cached: r.usage.cacheReadTokens, output: r.usage.outputTokens }, r.model, new Date(now()), limits);
            if (r?.failed) throw new Error('no answer');
            return r?.text;
          } }).catch(error => { state = 'error'; log(`TideCheck second opinion: ${error?.message ?? error}`); });
          if (stop.aborted) return; task.opinion = list ?? []; task.rules = list?.rules; task.second = limit.aborted ? 'late' : state ?? (list?.lost ? 'error' : list ? 'done' : 'none');
        } else if (task.opinion.length) { (await compare(task.opinion, answers)).forEach((n, i) => { if (n.got) Object.assign(task.opinion[i], n); }); }
        // Blind spots cost no AI credit, so they are tried after every fix again.
        const odd = probes(task.opinion), scope = sources.map(strip), [got, programs] = stop.aborted ? [[], { rows: [], tried: [] }] : await Promise.all([odd.length ? answersOf({ root: dir, examples: odd, run: one, ms: 12e3 }) : [], tryPrograms({ root: dir, sources: scope, run: one })]);
        const { rows, more } = rowsOf(odd, got, 6 - programs.rows.length); found.strange = [...programs.rows, ...rows]; found.moreStrange = more; found.programs = programs.tried;
        found.items = task.opinion; found.second = task.second; found.rules = task.rules;
      })(),
    ]);
    return found;
  }
  // Tests for the mistakes that nobody noticed, written and tried apart from the chat. Gives a request, '' if there is nothing to add, or undefined if the chat has to do it.
  async function extraFor({ s, c, stop, say, dir, part, strip, tests, run, mistakes, points }) {
    if (!think || !c.task.missed?.length) return undefined;
    const mine = new Map([...tests].filter(([f]) => !part || f.startsWith(part + '/')).map(([f, t]) => [strip(f), t])), missed = c.task.missed.slice(0, 12), place = placeFor(mine, missed); if (!place) return undefined;
    say('Writing extra tests');
    const sources = []; let size = 0; for (const f of new Set(missed.map(m => m.file))) { const t = await readFile(join(dir, f), 'utf8').catch(() => ''); if (t && size + t.length <= 40e3) { sources.push([f, t]); size += t.length; } } if (!sources.length) return undefined;
    const words = c.words ?? [], plan = readExtra(await askApart(s, c.task, extraBrief({ words, points, sources, place, missed, topics: topicsOf(words.join('\n'), sources.map(x => x[1]).join('\n')) }), stop, 'extra') ?? '', place.lang); if (!plan || stop.aborted) return undefined; if (!plan.tests.length) return '';
    say('Trying the extra tests');
    const done = await inLine(() => tryExtra({ root: dir, place, plan, missed, checks: run.map(k => ({ ...k, folder: strip(k.folder) })), run: (k, cwd) => runCheck(subprocess, k, { cwd, timeoutMs: 60e3, signal: stop }), signal: stop }), stop);
    if (!done || !('tests' in done)) return undefined; if (!done.text && !done.failing.length) return '';
    return extraRequest({ file: part ? `${part}/${place.file}` : place.file, lang: place.lang, mistakes, done });
  }
  const shown = (items, part, state, rules, strange, moreStrange) => items?.length || state ? { part, state, rules, strange: strange?.length ? strange : undefined, moreStrange: moreStrange || undefined, items: (items ?? []).map(e => ({ ...e, call: callText(e), code: codeSays(e), other: otherSays(e) })) } : undefined;
  const stillWrong = items => { const e = items.find(isWrong); return e && `You chose ${otherSays(e)} for ${callText(e)}, but the code gives ${codeSays(e)}.`; };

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

  async function check(agent, turn, { signal, now: asked = false, weak = [], touched, tests }) {
    const s = agent.session, c = chat(s), root = folder(s), old = asked ? store.cards(s.id)[turn] : undefined;
    if (asked) {
      // Running again must not make weakened tests disappear. Look afresh for the current task, else keep what the card said.
      weak = old?.weak ?? [];
      if (turn === c.turn && c.task?.tests && c.task.root === root) { const n = await snapshot(root); if (n.complete) tests = n.tests; if (n.complete) weak = weakened(c.task.tests, n.tests); }
    }
    const agreedTo = () => !!old?.accepted && SAME(old.weak) === SAME(weak) || undefined; let accepted = agreedTo();
    // Running the checks on a paused task does not end the pause.
    const paused = old?.paused ?? (old?.state === 'paused' ? old.note : undefined);
    let saved = turn === (c.turn ?? turn) ? store.points(s.id)?.points : old?.points;
    if (!tests) { const n = await snapshot(root); tests = n.tests; }
    const put = card => save(s, turn, { ...card, paused, folders, left, used: asked ? old?.used : usage(c), points: saved?.length ? outcome(saved, cover(card.results)) : undefined });
    // Page tests count like the tests in files: by name, with their own proof that they notice something.
    const cover = results => c.cover = { tests: page ? new Map([...tests, ...pages.map(p => [p.file, page.tests.filter(t => t.file === p.file).map(t => JSON.stringify(t.name)).join('\n')])]) : tests, results, failed: failed && page ? [...failed, ...page.tests.map(t => t.name)] : failed, idle: page?.tests.filter(t => t.easy).map(t => t.name) };
    // Folders that this task already checked stay in, so a failure there cannot disappear behind a change elsewhere.
    const where = { touched, folders: [...new Set([...(old?.folders ?? []), ...(c.task?.folders ?? [])])] };
    let folders = where.folders, left, failed, page, pages = [], prepare;
    const own = c.running = new AbortController(), stop = signal ? AbortSignal.any([signal, own.signal]) : own.signal;
    try {
      const checks = await findChecks(root, where), task = c.task;
      const plain = config.pages === false ? [] : await findPages(root, asked ? old?.page?.files ?? [] : [...new Set([...(touched ?? []), ...(task?.touched ?? [])])]); if (browser()) pages = plain;
      const want = !asked && touched && config.starter !== false && task && !task.starter && !task.rounds ? kindOf(touched, checks) : undefined, base = want && baseOf(want.sources[0]);
      if (want && ![...tests.keys(), ...(task.tests?.keys() ?? [])].some(t => inBase(base, t)) && !c.noStarter?.has(base) && !store.starters(root).never.includes(base)) {
        put({ state: 'asking', results: [], weak });
        if (await mayWrite(agent, root, base, stop)) {
          task.starter = { base, sources: want.sources.filter(f => inBase(base, f)), before: new Set(tests.keys()) };
          return { ...put({ state: 'writing', results: [], weak }), steer: request({ ...want, sources: task.starter.sources }, saved ?? [], await topicsFor(root, task.starter.sources, c)), writing: true };
        }
        (c.noStarter ??= new Set()).add(base);
      }
      if (!checks.length && !pages.length) return put({ state: 'unverified', note: plain.length ? 'TideCheck can try web pages only with Microsoft Edge, and did not find it on this PC.' : task?.starter && !asked ? 'DeepSeek wrote no tests that TideCheck can run.' : touched ? 'TideCheck found no checks for the files that changed.' : 'This project has no checks that TideCheck can run.', results: [], weak });
      folders = [...new Set(checks.map(k => k.folder).filter(Boolean))]; if (c.task) c.task.folders = folders;
      if (checks.more) left = `${checks.more} more ${checks.more === 1 ? 'folder' : 'folders'} with checks ${checks.more === 1 ? 'was' : 'were'} not run, because TideCheck runs five at most.`;
      const run = checks.filter(k => /^test\b/.test(k.id)), extras = [];
      // Only the project around the change is copied, not its neighbours.
      const at = task?.starter && !asked ? task.starter.base : new Set(run.map(k => k.folder)).size === 1 ? run[0].folder : '', part = old?.opinion?.part ?? (at && run.length && run.every(k => k.folder === at || k.folder.startsWith(at + '/')) ? at : '');
      const strip = f => part ? f.slice(part.length + 1) : f, dir = part ? join(root, part) : root; let functions = [];
      if (!asked && touched && task && run.length) {
        task.scope = [...(task.touched ?? touched)].filter(f => languageOf(f) && !isTest(f) && (!part || f.startsWith(part + '/')) && (!task.starter || inBase(task.starter.base, f)));
        if (config.mistakes !== false && task.scope.length) extras.push(HARDER.mistakes);
        if (config.second !== false && think) { functions = await callable(dir, task.scope.map(strip)).catch(() => []); if (functions.length) extras.push(HARDER.second); }
      }
      if (pages.length) extras.push(HARDER.page);
      const may = id => (asked || extras.includes(HARDER[id])) && store.approved(root, HARDER[id]);
      put({ state: 'asking', results: [], weak });
      if (!await permission(agent, c, root, checks, where, stop, asked, extras)) {
        return put({ state: 'unverified', note: stop.aborted ? 'The checks were stopped before they started.' : 'Nobody allowed the checks, so nothing was run. Type /check to be asked again.', results: [], weak });
      }
      put({ state: 'checking', results: [], weak });
      const before = c.task?.before ?? store.last(root); if (c.task) c.task.before ??= before;
      const results = await inLine(() => runAll(root, checks, stop), stop);
      const brief = r => ({ ...r, signature: undefined, output: r.status === 'passed' ? '' : excerpt(r.output) });
      if (pages.length && !stop.aborted && may('page')) {
        const say = doing => { if (!stop.aborted) put({ state: 'checking', doing, results: [], weak }); }, plainResults = results.length, words = c.words ?? [];
        if (task && !asked) {
          // Tests that nobody accepted and that failed to the end of an earlier task are written afresh.
          if (!task.pageBefore) for (const p of pages) { const l = store.pages(root)[p.file]; if (l?.some(t => t.mine && t.failed)) store.pages(root, p.file, l.filter(t => !(t.mine && t.failed))); }
          task.pageBefore ??= store.pages(root);
          if (task.pageFrom !== undefined) { task.pageCost = (task.pageCost ?? 0) + task.dollars - task.pageFrom; task.pageFrom = undefined; }
          for (const { file, tests: l } of task.pagePlan ?? []) store.pages(root, file, [...(store.pages(root)[file] ?? []), ...l].slice(-12));
          task.pagePlan = undefined;
        }
        const play = async doing => {
          say(doing); const mine = store.pages(root);
          const r = await inLine(() => tryPage({ subprocess, root, pages, tests: mine, offline: wantsOffline(words.join('\n')), signal: stop, program: browser(), say: () => say('Trying the page') }), stop);
          if (r.results) { results.splice(plainResults, Infinity, ...r.results); page = { files: pages.map(p => p.file), tests: r.about, own: Object.entries(mine).some(([f, l]) => pages.some(p => p.file === f) && l.some(t => t.mine)) || undefined }; }
        };
        await play('Opening the page');
        const fine = () => results.every(r => r.status === 'passed'), able = !asked && task && think && words.join('').length >= 8;
        if (page && able && !stop.aborted && fine() && !task.pageAsked) {
          const names = f => (store.pages(root)[f] ?? []).map(t => t.name), open = (saved ? outcome(saved, cover(results)) : []).some(p => p.state === 'open' && !namesOf(p).length);
          const todo = pages.filter(p => p.lively && (open || !names(p.file).length)).slice(0, 2);
          if (todo.length) {
            task.pageAsked = task.pointed = true; say('Writing page tests'); let added = false; prepare = [];
            for (const p of todo) {
              const source = await sourceOf(root, p.file), had = names(p.file), points = (saved ?? []).map(x => x.text);
              const plan = readPlan(await askApart(s, task, writeBrief({ words, points, file: p.file, source, had }), stop), { source, points, had }); if (!plan || stop.aborted) continue;
              const mark = plan.tests.map(t => ({ ...t, mine: true }));
              if (saved?.length && plan.covers.some(l => l.length)) saved = store.points(s.id, { ...store.points(s.id), points: linked(saved, plan.covers) })?.points ?? saved;
              if (plan.needs.length) { prepare.push({ file: p.file, needs: plan.needs }); (task.pagePlan ??= []).push({ file: p.file, tests: mark }); }
              else if (mark.length) { store.pages(root, p.file, [...(store.pages(root)[p.file] ?? []), ...mark].slice(-12)); added = true; }
            }
            if (added && !stop.aborted) await play('Trying the page');
          }
        }
        // One more look at tests that failed or prove nothing, before DeepSeek is sent to look for a mistake that may not be there.
        const poor = page && able && !stop.aborted && !task.pageLooked && results.slice(0, plainResults).every(r => r.status === 'passed') ? page.tests.find(t => !t.ok || t.easy) : undefined;
        if (poor) {
          task.pageLooked = true; say('Looking at the page tests again');
          const file = poor.file, list = store.pages(root)[file] ?? [], mineHere = page.tests.filter(t => t.file === file), failedHere = mineHere.filter(t => !t.ok), idle = mineHere.filter(t => t.easy).map(t => t.name), source = await sourceOf(root, file);
          const fixed = readReview(await askApart(s, task, reviewBrief({ words, points: (saved ?? []).map(x => x.text), file, source, tests: list.map(({ name, steps }) => ({ name, steps })), failed: failedHere, idle }), stop), { tests: list, failed: failedHere, idle, source });
          if (fixed.size && !stop.aborted) { store.pages(root, file, list.map(t => fixed.has(t.name) ? { ...t, steps: fixed.get(t.name), mine: true } : t)); await play('Trying the page'); }
        }
        if (page && task && !asked) page.dollars = task.pageCost ? Number(task.pageCost.toFixed(5)) : undefined; else if (page) page.dollars = old?.page?.dollars;
        for (const [f, l] of Object.entries(task?.pageBefore ?? {})) for (const t of l) { const now = store.pages(root)[f]?.find(n => n.name === t.name); if (now && SAME(now.steps) !== SAME(t.steps) && !weak.some(w => w.file === `page test "${t.name}"`)) weak = [...weak, { file: `page test "${t.name}"`, why: 'changed' }]; }
        accepted = agreedTo();
      }
      if (stop.aborted) return put({ state: 'unverified', note: 'The checks were stopped before they finished.', results: results.map(brief), weak });
      for (const r of results) if (r.status === 'failed' && !c.task?.rounds && store.same(before[r.id], r)) r.older = true;
      store.remember(root, results);
      const rounds = c.task?.rounds ?? 0, d = decide({ results, left: !!left, weak: accepted ? [] : weak, rounds, maxFixes: asked ? 0 : maxFixes, lastSignature: c.task?.signature });
      // Tests that DeepSeek wrote itself can never give "Passed" until the user accepts them.
      if (task?.starter && !asked && tests.size) store.starters(root, { files: [...new Set([...store.starters(root).files, ...[...tests.keys()].filter(f => !task.starter.before.has(f))])] });
      const own = store.starters(root), clean = results.length > 0 && results.every(r => r.status === 'passed');
      const used = [...tests.keys()].filter(f => run.some(k => !k.folder || f.startsWith(k.folder + '/'))), mine = used.length > 0 && used.every(f => own.files.includes(f));
      let starter = mine ? { files: used, ...(SAME(own.tried?.files) === SAME(used) ? { noticed: own.tried.noticed, total: own.tried.total } : {}) } : undefined, again, empty;
      if (starter?.total) failed = own.tried.failed;
      const say = doing => { if (!stop.aborted) put({ state: 'checking', doing, results: [], weak }); };
      if (mine && task?.starter && !asked && clean) {
        const base = task.starter.base, all = [...new Set([...task.starter.sources, ...(touched ?? [])])].filter(f => inBase(base, f)), sources = kindOf(all, [])?.sources ?? task.starter.sources;
        const h = await inLine(() => hollow({ root: dir, sources: sources.map(strip), checks: run.map(k => ({ ...k, folder: strip(k.folder) })), run: (k, cwd) => runCheck(subprocess, k, { cwd, timeoutMs: 60e3, signal: stop }) }), stop);
        starter = { files: used, noticed: h.noticed, total: h.total }; failed = h.failed; store.starters(root, { tried: { ...starter, failed } });
        if (h.state === 'weak') empty = h;
      }
      let mistakes = old?.mistakes, items = old?.opinion?.items, second = old?.opinion?.state, rules = old?.opinion?.rules, strange = old?.opinion?.strange, moreStrange = old?.opinion?.moreStrange, gaps = old?.gaps, programs, note;
      try {
        if (clean && !asked && extras.length) {
          const more = await harder({ agent, c, root, run, functions, may, stop, say, dir, strip }); mistakes = more.mistakes; items = more.items; second = more.second; rules = more.rules; strange = more.strange; moreStrange = more.moreStrange; programs = more.programs;
        } else if (clean && asked && items?.length && may('second')) {
          const now = await compare(items, list => answersOf({ root: dir, examples: list, run: (k, cwd) => runCheck(subprocess, k, { cwd, timeoutMs: 60e3, signal: stop }) }));
            items = items.map((e, i) => now[i].got ? now[i] : e);
        }
        const doubt = clean && !stop.aborted ? (items ?? []).filter(e => isOpen(e) && (asked || !e.asked)).slice(0, 3) : [];
        if (doubt.length) { put({ state: 'asking', results: [], weak }); await decideWith(agent, doubt, stop); }
      } catch (error) { log(`TideCheck harder tests: ${error?.message ?? error}`); }
      if (clean && !asked && !stop.aborted && config.second !== false && task?.scope?.length && (!functions.length || may('second'))) gaps = await gapsOf({ root: dir, sources: task.scope.map(strip), items, programs }).catch(() => undefined);
      const wrong = (items ?? []).filter(isWrong), rest = { gaps: gaps?.length ? gaps : undefined, results: results.map(brief), weak, starter, mistakes, opinion: shown(items, part, second, rules, strange, moreStrange), page, root: (starter || page) && root };
      if (wrong.length) note = stillWrong(items);
      // A page that opens is not yet a page that works.
      const opened = !!page && results.some(r => /^page:/.test(r.id) && r.status === 'passed'), untried = opened && pages.some(p => p.lively && !page.tests.some(t => t.file === p.file)), unopened = pages.length > 0 && !page; if (page) page.untried = untried || undefined;
      if (d.state !== 'failed' && d.state !== 'fixing' && !note) note = untried ? 'The page opens without errors, but nobody tried its buttons, keys or mouse actions.' : unopened ? 'The web page was not opened, because you did not allow it.' : undefined;
      const state = wrong.length ? 'failed' : (mine || untried || unopened || page?.own || (items ?? []).some(isOpen)) && d.state === 'passed' ? 'partly' : d.state;
      if (clean && !asked && task && !stop.aborted && rounds < maxFixes) {
        const parts = [];
        if (wrong.length && !task.decided) { task.decided = true; parts.push(['The user compared real answers and decided what is right:', ...wrong.map(e => `- ${callText(e)} must give ${otherSays(e)}. The code gives ${codeSays(e)}.`), 'State the cause in one sentence, fix it for every case like this, and add a test for each of these examples.'].join('\n')); }
        const poor = mistakes?.state === 'done' && mistakes.total - mistakes.noticed > 1 && mistakes.noticed < mistakes.total * .9 ? mistakes : undefined;
        if ((empty || poor) && !task.strengthened) { task.strengthened = true; const own = poor && !empty ? await extraFor({ s, c, stop, say, dir, part, strip, tests, run, mistakes: poor, points: (saved ?? []).map(p => p.text) }) : undefined; if (own !== undefined) { if (own) parts.push(own); } else if (!stop.aborted) parts.push(stronger({ empty, mistakes: poor, own: !task.starter, topics: task.starter ? [] : await topicsFor(root, task.scope, c) })); }
        if (stop.aborted) return put({ state: 'unverified', note: 'The checks were stopped before they finished.', results: results.map(brief), weak });
        const now = saved?.length ? outcome(saved, cover(results)) : [], open = now.filter(p => p.state === 'open' && !namesOf(p).length);
        if (prepare?.length) { task.pageFrom = task.dollars; parts.push(...prepare.map(p => needsRequest(p.file, p.needs))); }
        if (open.length && !task.pointed && results.some(r => /^test\b/.test(r.id))) { task.pointed = true; parts.push(openPoints(open, now)); }
        if (parts.length) again = { text: parts.join('\n\n'), doing: wrong.length ? 'Fixing and adding tests' : prepare?.length ? 'Preparing the page for its tests' : 'Improving the tests' };
      }
      if (page && task && !asked && !again && d.state !== 'fixing') {
        for (const f of page.files) { const l = store.pages(root)[f], bad = page.tests.filter(t => t.file === f && !t.ok).map(t => t.name); if (l?.some(t => !!t.failed !== bad.includes(t.name))) store.pages(root, f, l.map(({ failed: _, ...t }) => bad.includes(t.name) ? { ...t, failed: true } : t)); }
        if (task.pageCost && !task.pagePaid) { task.pagePaid = true; store.pageCosts(task.pageCost); }
      }
      if (again) return { ...put({ ...rest, state: 'writing', doing: again.doing, after: { state, note } }), steer: again.text, writing: true };
      return { ...put({ ...rest, state, note, accepted, fixes: old?.fixes ?? rounds, maxFixes }), steer: d.steer, signature: d.signature };
    } finally { if (c.running === own) c.running = undefined; }
  }

  // Measures how long the user takes to answer, so it does not count as working time.
  function waiting(agent) {
    const task = agent?.session && chats.get(agent.session.id)?.task, from = now();
    if (!task) return () => {}; settleTime();
    if (task.asking) { task.asking++; } else { task.asking = 1; task.askedAt = from; }
    return () => { settleTime(); if (--task.asking === 0) task.waited += Math.max(0, (task.restAt ?? now()) - task.askedAt); };
  }

  // The app calls beat() every few seconds. A long gap between two calls means that the PC slept, and sleep is not work.
  const NAP = 90e3; let beaten;
  function beat() {
    const t = now(), gap = beaten === undefined ? 0 : t - beaten; beaten = t; if (gap < NAP) return;
    for (const { task } of chats.values()) if (task && !task.restAt && !task.asking) task.waited += gap;
  }
  // Before anything changes, the time until now is settled, so that no hour counts twice.
  const settleTime = () => { if (beaten !== undefined) beat(); };

  return {
    guard, waiting, limits, beat,
    cards: id => store.cards(id),
    // An answer has ended. Until the next one starts, nobody works, so the clock stands still.
    ended(session) { settleTime(); const t = chats.get(session?.id)?.task; if (t) t.restAt ??= now(); },
    // Before each step. 'pause' means: do not start this step.
    step: ({ agent, turn, step, messages }) => guard.run('step', async () => {
      const s = agent.session; settleTime(); if (!mine(s)) return;
      const c = chat(s); c.turn = turn; c.agent = agent;
      // The user's own words, for the second opinion.
      for (const m of messages ?? []) if (m.source?.kind === 'user' && !(c.heard ??= new Set()).has(m.id)) { c.heard.add(m.id); const text = (Array.isArray(m.content) ? m.content : []).map(b => b?.type === 'text' ? b.text : '').join('\n').trim(); if (text) c.words = [...(c.words ?? []), text.slice(0, 3000)].slice(-5); }
      if (step === 1) store.dropFrom(s.id, turn);
      const fresh = !c.task || step === 1 && messages.some(m => m.source?.kind === 'user');
      if (fresh) { c.task = newTask(now()); if (c.keep) c.keep = false; else if (store.points(s.id)) store.points(s.id, null); }
      if (c.task.restAt) { if (c.task.asking) { c.task.waited += Math.max(0, c.task.restAt - c.task.askedAt); c.task.askedAt = now(); } c.task.waited += now() - c.task.restAt; c.task.restAt = undefined; }
      const over = overLimit(c.task, limits, now());
      if (over) {
        save(s, turn, { state: 'paused', note: `${over.text} TideCheck paused it so it cannot run away. No work was deleted.`, results: [], weak: [], used: usage(c) });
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
        task.touched = new Set([...(task.touched ?? []), ...touched].filter(f => current.files.has(f)));
        // Test names for points are work too, although no file changed.
        const named = task.named; task.named = false;
        if (!touched.length) {
          // DeepSeek was asked for a fix and changed nothing: the failure stands.
          if (task.writing) { task.fixing = task.writing = false; const old = store.cards(s.id)[task.cardTurn]; save(s, turn, old?.results?.length ? { ...old, state: 'partly', ...old.after, after: undefined, doing: undefined, root, ...(named && c.cover && store.points(s.id) ? { points: outcome(store.points(s.id).points, c.cover) } : {}) } : { ...old, state: 'unverified', note: 'DeepSeek wrote no tests, so nothing was checked.' }); }
          else if (task.fixing) { task.fixing = false; save(s, turn, { ...store.cards(s.id)[task.cardTurn], state: 'failed' }); }
          ok = true; return;
        }
        const wrote = task.writing && !!task.starter; task.writing = false;
        const result = await check(agent, turn, { signal, touched, tests: current.tests, weak: wrote ? [] : weakened(task.tests ?? new Map(), current.tests) });
        ok = true;
        if (signal?.aborted || result.note) { task.fixing = false; return; }
        const after = await snapshot(root); if (after.complete) { after.root = root; c.seen = after; }
        // From here on the new tests are protected like any other.
        if (wrote && after.complete) task.tests = after.tests;
        const theirs = agent.inbox?.nextStep?.some(m => m.source?.kind === 'user');
        if (result.steer && result.writing) {
          if (theirs) { save(s, turn, { ...result, steer: undefined, writing: undefined, doing: undefined, after: undefined, state: result.after?.state ?? 'unverified', note: result.after ? result.after.note : 'You wrote a new message, so no tests were written.' }); return; }
          task.writing = task.fixing = true; task.cardTurn = turn;
          agent.steer({ id: randomUUID(), role: 'user', content: [{ type: 'text', text: result.steer }], source: { kind: SOURCE } });
          return;
        }
        if (result.steer && !theirs) {
          const wrong = result.results?.find(r => r.status === 'failed' && !r.older);
          if (wrong) task.mistake ??= { found: now(), chat: s.id, root, files: touched.slice(0, 5), label: wrong.label, summary: wrong.summary, output: String(wrong.output ?? '').slice(-2000) };
          task.rounds = (task.rounds ?? 0) + 1; task.signature = result.signature; task.fixing = true; task.cardTurn = turn;
          save(s, turn, { ...result, steer: undefined, signature: undefined, fixes: task.rounds });
          agent.steer({ id: randomUUID(), role: 'user', content: [{ type: 'text', text: result.steer }], source: { kind: SOURCE } });
          return;
        }
        task.fixing = false;
        if (result.state === 'passed' || result.state === 'partly') { if (task.mistake) store.fixed({ ...task.mistake, at: now(), rounds: task.rounds ?? 1 }); task.mistake = undefined; task.rounds = 0; task.signature = undefined; }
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
    // DeepSeek names the points of its task. Returns nothing where they are not needed.
    points(agent, list) {
      const s = agent?.session; if (config.points === false || !mine(s) || !chat(s).task) return undefined;
      const c = chat(s), task = c.task, points = clean(list);
      // Sent back once, for example when other instructions made DeepSeek write Chinese to an English speaker.
      if (!task.language && !store.points(s.id)) { const other = foreign(c.words ?? [], points); if (other) { task.language = true; return { foreign: other }; } }
      task.named = true;
      return store.points(s.id, merge(store.points(s.id), points));
    },
    pointsOf: id => store.points(id),
    usageOf: id => usage(chats.get(id)),
    // DeepSeek writes a code file and has not said what "done" means: remind it, once for each task.
    wrote(session, tool, args) {
      const c = chats.get(session?.id), task = c?.task; if (tool !== 'write' || config.points === false || !task || task.reminded || task.starter || task.rounds || !mine(session) || store.points(session.id)) return;
      let a = args; if (typeof a === 'string') { try { a = JSON.parse(a); } catch { return; } }
      if (typeof a?.file_path !== 'string' || !isCode(a.file_path.replaceAll('\\', '/'))) return;
      task.reminded = true; c.agent?.steer({ id: randomUUID(), role: 'user', content: [{ type: 'text', text: REMINDER }], source: { kind: SOURCE } });
    },
    // The user changes or skips the points. Returns what DeepSeek must know.
    edit(id, list) {
      const old = store.points(id); if (!old) return undefined;
      const points = clean(list).map(p => { const same = old.points.find(o => o.text === p.text); return namesOf(same).length ? { ...same, text: p.text } : { text: p.text }; });
      store.points(id, points.length ? { points, edited: true } : { points: [], skipped: true });
      return points.length ? `The user changed the points that say what "done" means:\n${points.map((p, i) => `${i + 1}. ${p.text}`).join('\n')}\nWork towards these.` : 'The user does not want points for this task. Go on without them.';
    },
    always: () => store.always('.'), askAgain: root => store.askAgain(root),
    // The next user message continues the same task, so its points stay.
    resume: session => { chat(session).keep = true; },
    accept(id, turn) {
      let card = store.cards(id)[turn];
      if (card?.state === 'partly' && card.page?.own && card.root) {
        for (const [f, l] of Object.entries(store.pages(card.root))) if (card.page.files.includes(f)) store.pages(card.root, f, l.map(({ mine, ...t }) => t));
        card = { ...card, page: { ...card.page, own: undefined }, starter: card.starter ?? {}, note: undefined };
      }
      if (card?.state === 'partly' && card.starter) {
        if (card.root) store.starters(card.root, { files: store.starters(card.root).files.filter(f => !card.starter.files?.includes(f)) });
        const all = !card.left && card.results.length > 0 && card.results.every(r => r.status === 'passed') && (!card.weak?.length || card.accepted) && !card.opinion?.items.some(isOpen) && !card.page?.untried;
        const next = { ...card, starter: undefined, own: true, state: all ? 'passed' : 'partly' }; store.card(id, turn, next); return next;
      }
      if (card?.state !== 'partly' || !card.weak?.length) return card;
      const all = !card.left && card.results.length > 0 && card.results.every(r => r.status === 'passed') && !card.opinion?.items.some(isOpen) && !card.page?.untried;
      const next = { ...card, accepted: true, state: all ? 'passed' : 'partly' };
      store.card(id, turn, next); return next;
    },
    forget: session => { chats.get(session?.id)?.running?.abort(); chats.delete(session?.id); },
  };
}
