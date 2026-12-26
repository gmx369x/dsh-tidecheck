// Notices tests that were deleted, skipped or loosened.
const count = (text, re) => (text.match(re) ?? []).length;
function measure(file, raw) {
  const text = raw.replace(/\/\*[\s\S]*?\*\//g, '').replace(file.endsWith('.py') ? /(^|\s)#.*$/gm : /(^|\s)\/\/.*$/gm, '$1');
  return {
    tests: count(text, /\b(?:test|it)(?:\.\w+)*\s*\(|\bdef test_|\bfunc Test|#\[(?:\w+::)?test\]/g),
    skips: count(text, /\b(?:test|it|describe|suite)\.(?:skip|todo|only)\b|\bx(?:it|test|describe)\s*\(|\bskip\s*:\s*(?:true|['"])|pytest\.(?:mark\.)?(?:skip|skipif|xfail)\b|\bunittest\.(?:skip|expectedFailure)|\bskipTest\s*\(|\bSkipTest\b|\bt\.Skip|#\[ignore/g),
    checks: count(text, /\b(?:assert\w*|expect)\b/g),
  };
}

export function weakened(before, after) {
  const found = [], fresh = [...after].filter(([f]) => !before.has(f)).map(([f, t]) => ({ ...measure(f, t), used: false }));
  for (const [file, text] of [...before].sort(([a], [b]) => a < b ? -1 : 1)) {
    const was = measure(file, text), still = after.get(file);
    if (still === undefined) {
      const moved = fresh.find(n => !n.used && n.tests >= was.tests && n.checks >= was.checks && n.skips <= was.skips);
      if (moved) moved.used = true; else found.push({ file, why: 'deleted' });
      continue;
    }
    const is = measure(file, still);
    if (is.skips > was.skips) found.push({ file, why: 'skipped' });
    else if (is.tests < was.tests) found.push({ file, why: 'fewer tests' });
    else if (is.checks < was.checks) found.push({ file, why: 'fewer checks' });
  }
  return found;
}
