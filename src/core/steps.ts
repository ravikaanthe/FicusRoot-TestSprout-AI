import fs from 'node:fs';
import path from 'node:path';
import { log } from './log.js';
import type { PwReport, PwStepJson } from './results.js';

/**
 * Puts the steps recorded by step-reporter.cjs into Playwright's JSON (results[].steps, the
 * same place older Playwright versions used), matched by file, line, column, project and retry.
 * Kept free of the test runner so the CI summary script (ficusroot-ci/) can use it too.
 */
export function mergeSteps(report: PwReport, stepsFile: string, projectDir: string): void {
  if (!fs.existsSync(stepsFile)) return;
  try {
    type Rec = { file: string; line: number; column: number; project: string; retry: number; steps: PwStepJson[] };
    const recs = (JSON.parse(fs.readFileSync(stepsFile, 'utf8')) as { tests: Rec[] }).tests;
    const norm = (p: string) => p.replace(/\\/g, '/');
    const relFile = (p: string) => {
      const r = path.relative(projectDir, p);
      return r && !r.startsWith('..') && !path.isAbsolute(r) ? norm(r) : norm(p);
    };
    const fix = (steps: PwStepJson[]): PwStepJson[] =>
      steps.map((s) => ({ ...s, ...(s.location ? { location: { ...s.location, file: relFile(s.location.file) } } : {}), ...(s.steps ? { steps: fix(s.steps) } : {}) }));
    const walk = (suite: NonNullable<PwReport['suites']>[number]) => {
      for (const spec of suite.specs ?? []) {
        for (const t of spec.tests) {
          for (const r of t.results) {
            const rec = recs.find((x) => x.line === spec.line && x.column === spec.column && (x.project ?? '') === (t.projectName ?? '') && x.retry === r.retry && norm(x.file).endsWith(norm(spec.file)));
            if (rec) r.steps = fix(rec.steps);
          }
        }
      }
      for (const s of suite.suites ?? []) walk(s);
    };
    for (const s of report.suites ?? []) walk(s);
  } catch (e) {
    log.warn('Could not read the recorded test steps', e);
  }
}
