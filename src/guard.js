// Runs our code so that a fault can never reach the chat. After three faults in a day TideCheck rests until the next day.
const DAY = 24 * 3600e3, MAX = 3;

export function makeGuard({ now = Date.now, log = () => {} } = {}) {
  let faults = [], last;
  const off = () => { faults = faults.filter(t => now() - t < DAY); return faults.length >= MAX; };
  return {
    off,
    last: () => last,
    async run(name, fn, fallback) {
      if (off()) return fallback;
      try { return await fn(); }
      catch (error) {
        faults.push(now()); last = `${name}: ${error?.message ?? error}`;
        try { log(`TideCheck fault in ${name}: ${error?.stack ?? error}`); } catch {}
        return fallback;
      }
    },
  };
}
