// Temporary folders for the tests, removed when the tests end.
import { mkdtempSync, realpathSync, rmSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path';
const made = [];
export const tempDir = () => { const d = mkdtempSync(join(realpathSync.native(tmpdir()), 'tidecheck-test-')); made.push(d); return d; };
process.on('exit', () => { for (const d of made) try { rmSync(d, { recursive: true, force: true, maxRetries: 3 }); } catch {} });
