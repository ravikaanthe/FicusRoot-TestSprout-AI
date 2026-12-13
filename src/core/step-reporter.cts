/**
 * FicusRoot step recorder: a tiny Playwright reporter that run_tests adds next to the
 * project's own reporters (the project's config is never changed). It records every
 * step of every test (passed ones too) so reports can show where a test failed.
 * Output: JSON at FICUSROOT_STEPS_FILE. Written as CommonJS so any Playwright loads it.
 * It never prints anything.
 */
// eslint-disable-next-line @typescript-eslint/no-require-imports
import fs = require('node:fs');
// eslint-disable-next-line @typescript-eslint/no-require-imports
import path = require('node:path');

interface PwLocation { file: string; line: number; column: number }
interface PwStep {
  title: string;
  subtitle?: string;
  category: string;
  duration: number;
  error?: { message?: string };
  location?: PwLocation;
  params?: Record<string, unknown>;
  steps: PwStep[];
}
interface PwTest { title: string; location: PwLocation; parent: { project(): { name: string } | undefined } }
interface PwResult { retry: number; steps: PwStep[] }

/** Same shape as TestStepInfo in results.ts (kept separate: this file is CommonJS). */
interface RecordedStep {
  title: string;
  category: string;
  durationMs: number;
  error?: string;
  location?: { file: string; line: number };
  steps?: RecordedStep[];
}

const SENSITIVE_FIELD = /pass|pwd|secret|token|otp|pin\b|cvv|cvc|card|ssn|key/i;
const MAX_STEPS = 400;

/** Values of sensitive env vars (TEST_PASSWORD, API_TOKEN…) are masked wherever they appear. */
const secretValues = Object.entries(process.env)
  .filter(([k, v]) => /PASS|PWD|SECRET|TOKEN|KEY|CREDENTIAL/i.test(k) && v && v.length >= 3)
  .map(([, v]) => v as string);

function mask(text: string): string {
  let out = text;
  for (const v of secretValues) out = out.split(v).join('•••');
  return out;
}

function titleOf(s: PwStep): string {
  const locator = typeof s.params?.locator === 'string' ? s.params.locator : s.subtitle;
  let title = s.title;
  // Fill "secret" getByLabel('Password') → Fill "•••"
  if (typeof s.params?.value === 'string' && (SENSITIVE_FIELD.test(locator ?? '') || !locator)) {
    title = title.split(JSON.stringify(s.params.value)).join('"•••"').split(`"${s.params.value}"`).join('"•••"');
  }
  if (locator && !title.includes(locator)) title = `${title} ${locator}`;
  return mask(title).slice(0, 300);
}

class FicusrootStepReporter {
  private tests: unknown[] = [];
  private count = 0;

  printsToStdio(): boolean {
    return false;
  }

  private convert(s: PwStep): RecordedStep[] {
    if (this.count >= MAX_STEPS) return [];
    const error = s.error?.message ? mask(s.error.message).slice(0, 3000) : undefined;
    if (s.category === 'fixture' || s.category === 'test.attach') {
      // Playwright's own setup (browser, context, page…): only shown when it broke.
      return error ? [this.node(s, error, [])] : [];
    }
    const kids = s.steps.flatMap((c) => this.convert(c));
    if (s.category === 'hook' && /^(Before|After) Hooks$/.test(s.title)) return kids;
    // A hook with nothing inside (e.g. Playwright's "Worker Cleanup") is noise.
    if (s.category === 'hook' && !kids.length && !error) return [];
    if (['test.step', 'pw:api', 'expect', 'hook'].includes(s.category) || error) return [this.node(s, error, kids)];
    return kids;
  }

  private node(s: PwStep, error: string | undefined, kids: RecordedStep[]): RecordedStep {
    this.count++;
    return {
      title: titleOf(s),
      category: s.category,
      durationMs: Math.round(s.duration),
      ...(error ? { error } : {}),
      ...(s.location ? { location: { file: s.location.file, line: s.location.line } } : {}),
      ...(kids.length ? { steps: kids } : {}),
    };
  }

  onTestEnd(test: PwTest, result: PwResult): void {
    this.count = 0;
    this.tests.push({
      file: test.location.file,
      line: test.location.line,
      column: test.location.column,
      project: test.parent.project()?.name ?? '',
      retry: result.retry,
      steps: result.steps.flatMap((s) => this.convert(s)),
    });
  }

  onEnd(): void {
    const out = process.env.FICUSROOT_STEPS_FILE;
    if (!out) return;
    try {
      fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true }); // in CI the folder may not exist yet
      fs.writeFileSync(out, JSON.stringify({ version: 1, tests: this.tests }));
    } catch {
      /* the run itself matters more than the step log */
    }
  }
}

export = FicusrootStepReporter;
