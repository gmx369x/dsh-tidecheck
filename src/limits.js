// Limits for the whole task. Prices: api-docs.deepseek.com/quick_start/pricing, 26 December 2026, dollars per million tokens, off-peak.
const PRICES = [
  { name: /^deepseek.*flash/i, limit: 'dollars', cached: 0.003, input: 0.15, output: 0.6 },
  { name: /^deepseek.*pro\b/i, limit: 'dollarsPro', cached: 0.022, input: 0.66, output: 1.98 },
];
const known = model => PRICES.find(p => p.name.test(model ?? ''));
const peak = d => { const h = d.getUTCHours(), day = d.getUTCDay(); return day >= 1 && day <= 5 && (h >= 1 && h < 4 || h >= 6 && h < 10); };

export function price({ input = 0, cached = 0, output = 0 }, model, date) {
  const p = known(model); if (!p) return null;
  const dollars = (input * p.input + cached * p.cached + output * p.output) / 1e6;
  return Number((peak(date) ? dollars * 2 : dollars).toFixed(9));
}

export const newTask = now => ({ started: now, waited: 0, steps: 0, dollars: 0, share: 0 });

// Each model has its own limit. `share` is how much of it is used, so a task may change models halfway.
export function spend(task, usage, model, date, limits) {
  const cost = price(usage, model, date); if (cost === null) return;
  task.dollars += cost; task.share += cost / limits[known(model).limit];
}

export function overLimit(task, limits, now) {
  if (now - task.started - task.waited >= limits.minutes * 60e3) return { kind: 'time', text: `This task has worked for ${limits.minutes} minutes.` };
  if (task.steps >= limits.steps) return { kind: 'steps', text: `This task has taken ${limits.steps} steps.` };
  if (task.share >= 1) return { kind: 'cost', text: `This task has used about $${task.dollars.toFixed(2)} of AI credit.` };
  return null;
}
