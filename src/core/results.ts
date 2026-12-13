import { redact, stripAnsi } from './redact.js';

/** Our compact, stable view of a Playwright run. Shared by run_tests, reports and triage. */
export interface TestOutcome {
  title: string;
  /** Full title path, e.g. "cart.spec.ts › checkout › pays by card". */
  fullTitle: string;
  file: string;
  line?: number;
  project?: string;
  status: 'passed' | 'failed' | 'timedOut' | 'skipped' | 'interrupted' | 'flaky';
  durationMs: number;
  retries: number;
  error?: { message: string; stack?: string; snippet?: string; location?: { file: string; line: number; column: number } };
  attachments: { name: string; path?: string; contentType: string }[];
  /** Steps of the attempt shown (the failing one for failed/flaky tests). Absent when not recorded. */
  steps?: TestStepInfo[];
}

export interface TestStepInfo {
  title: string;
  category?: string;
  durationMs: number;
  error?: string;
  /** File relative to the project, and line. */
  location?: { file: string; line: number };
  steps?: TestStepInfo[];
}

export interface RunSummary {
  passed: number;
  failed: number;
  flaky: number;
  skipped: number;
  total: number;
  durationMs: number;
  startTime?: string;
  tests: TestOutcome[];
  /** Errors outside any test (e.g. config or syntax errors). */
  globalErrors: string[];
}

/* Minimal shapes of Playwright's JSON reporter output (only what we read). */
interface PwLocation { file: string; line: number; column: number }
interface PwError { message?: string; stack?: string; snippet?: string; location?: PwLocation }
/** A step: older Playwright JSON (duration, error object) or the FicusRoot recorder (durationMs, error text). */
export interface PwStepJson { title: string; category?: string; duration?: number; durationMs?: number; error?: string | PwError; location?: PwLocation | { file: string; line: number }; steps?: PwStepJson[] }
interface PwResult { status: string; duration: number; retry: number; errors?: PwError[]; error?: PwError; attachments?: { name: string; path?: string; contentType: string }[]; steps?: PwStepJson[] }
interface PwTest { projectName?: string; status?: string; results: PwResult[] }
interface PwSpec { title: string; file: string; line?: number; column?: number; tests: PwTest[] }
interface PwSuite { title: string; file?: string; specs?: PwSpec[]; suites?: PwSuite[] }
export interface PwReport { suites?: PwSuite[]; errors?: PwError[]; stats?: { startTime?: string; duration?: number } }

const clean = (s: string | undefined, max = 4000) => (s ? redact(stripAnsi(s)).slice(0, max) : undefined);

export function parseReport(report: PwReport): RunSummary {
  const tests: TestOutcome[] = [];
  const walk = (suite: PwSuite, titles: string[]) => {
    const here = suite.title ? [...titles, suite.title] : titles;
    for (const spec of suite.specs ?? []) {
      for (const t of spec.tests) {
        const last = t.results[t.results.length - 1];
        const firstFail = t.results.find((r) => r.status !== 'passed' && r.status !== 'skipped');
        const status = mapStatus(t.status, last?.status);
        const source = status === 'passed' || status === 'skipped' ? undefined : status === 'flaky' ? firstFail : last;
        const err = source ? mostUseful(source.errors?.length ? source.errors : source.error ? [source.error] : []) : undefined;
        tests.push({
          title: spec.title,
          fullTitle: [...here, spec.title].join(' › '),
          file: spec.file,
          line: spec.line,
          project: t.projectName || undefined,
          status,
          durationMs: t.results.reduce((s, r) => s + (r.duration ?? 0), 0),
          retries: Math.max(0, t.results.length - 1),
          error: err
            ? {
                message: clean(err.message) ?? 'Unknown error',
                stack: clean(err.stack, 2000),
                snippet: clean(err.snippet, 2000),
                location: err.location,
              }
            : undefined,
          attachments: (last?.attachments ?? []).map((a) => ({ name: a.name, path: a.path, contentType: a.contentType })),
          ...((source ?? last)?.steps?.length ? { steps: toSteps((source ?? last)!.steps!) } : {}),
        });
      }
    }
    for (const s of suite.suites ?? []) walk(s, here);
  };
  for (const s of report.suites ?? []) walk(s, []);

  const count = (st: TestOutcome['status'][]) => tests.filter((t) => st.includes(t.status)).length;
  return {
    passed: count(['passed']),
    failed: count(['failed', 'timedOut', 'interrupted']),
    flaky: count(['flaky']),
    skipped: count(['skipped']),
    total: tests.length,
    durationMs: report.stats?.duration ?? tests.reduce((s, t) => s + t.durationMs, 0),
    startTime: report.stats?.startTime,
    tests,
    globalErrors: (report.errors ?? []).map((e) => clean(e.message) ?? 'Unknown error'),
  };
}

function toSteps(steps: PwStepJson[]): TestStepInfo[] {
  return steps.map((s) => {
    const err = typeof s.error === 'string' ? s.error : s.error?.message;
    return {
      title: redact(stripAnsi(s.title)).slice(0, 300),
      ...(s.category ? { category: s.category } : {}),
      durationMs: Math.round(s.durationMs ?? s.duration ?? 0),
      ...(err ? { error: clean(err, 3000) } : {}),
      ...(s.location ? { location: { file: s.location.file, line: s.location.line } } : {}),
      ...(s.steps?.length ? { steps: toSteps(s.steps) } : {}),
    };
  });
}

/**
 * A timed-out test reports a generic "Test timeout exceeded" first, and the useful error
 * ("waiting for getByRole(…)", with the failing line) after it. Prefer the useful one.
 */
function mostUseful(errors: PwError[]): PwError | undefined {
  return errors.find((e) => /waiting for |Locator:|Expected|Received|strict mode violation/.test(e.message ?? '')) ?? errors.find((e) => e.location) ?? errors[0];
}

function mapStatus(testStatus: string | undefined, lastResult: string | undefined): TestOutcome['status'] {
  // Playwright test-level status: expected | unexpected | flaky | skipped
  if (testStatus === 'flaky') return 'flaky';
  if (testStatus === 'skipped') return 'skipped';
  if (testStatus === 'expected') return lastResult === 'skipped' ? 'skipped' : 'passed';
  if (lastResult === 'timedOut') return 'timedOut';
  if (lastResult === 'interrupted') return 'interrupted';
  if (lastResult === 'passed') return 'passed';
  return 'failed';
}

/** One-line human summary, e.g. "3 passed, 1 failed (12.4s)". */
export function summaryLine(s: RunSummary): string {
  const parts = [`${s.passed} passed`];
  if (s.failed) parts.push(`${s.failed} failed`);
  if (s.flaky) parts.push(`${s.flaky} flaky`);
  if (s.skipped) parts.push(`${s.skipped} skipped`);
  return `${parts.join(', ')} (${(s.durationMs / 1000).toFixed(1)}s)`;
}
