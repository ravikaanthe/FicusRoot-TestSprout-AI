import fs from 'node:fs';
import path from 'node:path';
import { UserFacingError } from './errors.js';
import { parseReport, type PwReport, type RunSummary } from './results.js';

/** Raw Playwright JSON saved by run_tests (newest last). */
export function runFiles(projectDir: string): string[] {
  const dir = path.join(projectDir, '.ficusroot', 'runs');
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((f) => f.startsWith('run-') && f.endsWith('.json'))
    .sort()
    .map((f) => path.join(dir, f));
}

export interface LoadedRun {
  path: string;
  raw: PwReport & { config?: { version?: string } };
  summary: RunSummary;
}

/** Loads one results file (default: the newest run in .ficusroot/runs, else test-results/results.json). */
export function loadRun(projectDir: string, resultsPath?: string): LoadedRun {
  const candidates = resultsPath
    ? [path.resolve(projectDir, resultsPath)]
    : [...runFiles(projectDir).reverse(), path.join(projectDir, 'test-results', 'results.json')];
  const file = candidates.find((f) => fs.existsSync(f));
  if (!file) {
    throw new UserFacingError('No test results found yet.', 'Run the tests first (run_tests, or "npx playwright test" with the json reporter), then create the report.');
  }
  const raw = JSON.parse(fs.readFileSync(file, 'utf8')) as LoadedRun['raw'];
  return { path: file, raw, summary: parseReport(raw) };
}

export interface TrendPoint {
  at: string;
  passed: number;
  failed: number;
  flaky: number;
  skipped: number;
  durationMs: number;
}

/** Pass/fail counts of the most recent runs (oldest first), for the trend chart. */
export function trend(projectDir: string, last = 15): TrendPoint[] {
  const points: TrendPoint[] = [];
  for (const f of runFiles(projectDir).slice(-last)) {
    try {
      const s = parseReport(JSON.parse(fs.readFileSync(f, 'utf8')) as PwReport);
      if (!s.total) continue;
      const stamp = /run-(\d{4}-\d{2}-\d{2})T(\d{2})-(\d{2})/.exec(path.basename(f));
      const at = s.startTime ?? (stamp ? `${stamp[1]}T${stamp[2]}:${stamp[3]}:00Z` : '');
      points.push({ at, passed: s.passed, failed: s.failed, flaky: s.flaky, skipped: s.skipped, durationMs: s.durationMs });
    } catch {
      /* skip unreadable files */
    }
  }
  return points;
}

/** The saved run before `currentPath` (or the newest saved run when `currentPath` is not one of them). */
export function previousRun(projectDir: string, currentPath: string): RunSummary | undefined {
  const files = runFiles(projectDir);
  const i = files.findIndex((f) => path.resolve(f) === path.resolve(currentPath));
  const prev = i === -1 ? files[files.length - 1] : files[i - 1];
  if (!prev) return undefined;
  try {
    return parseReport(JSON.parse(fs.readFileSync(prev, 'utf8')) as PwReport);
  } catch {
    return undefined;
  }
}
