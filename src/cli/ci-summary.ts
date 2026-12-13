#!/usr/bin/env node
/**
 * FicusRoot CI summary (Free, MIT). FicusRoot's "Set up CI" (setup_ci) copies this script into a
 * project as ficusroot-ci/summary.mjs, and the pipeline runs it after the Playwright step:
 *
 *   node ficusroot-ci/summary.mjs
 *
 * It turns Playwright's JSON results (+ the steps recorded by ficusroot-ci/step-reporter.cjs) into the
 * FicusRoot Markdown summary, saves it as ficusroot-report/summary.md and shows it on the run page:
 * the GitHub Actions job summary ($GITHUB_STEP_SUMMARY) or the Azure DevOps run summary (##vso uploadsummary).
 * Nothing is sent anywhere else. It never fails the build: the test step decides pass or fail.
 *
 * Settings (environment variables, all optional):
 *   PLAYWRIGHT_JSON_OUTPUT_FILE  results file (default ficusroot-report/results.json)
 *   FICUSROOT_STEPS_FILE         recorded steps (default ficusroot-report/steps.json)
 *   FICUSROOT_REPORT_DIR         where summary.md goes (default ficusroot-report)
 *   FICUSROOT_ARTIFACT           artifact name that holds screenshots and traces (shown in the summary)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseReport, summaryLine, type PwReport } from '../core/results.js';
import { mergeSteps } from '../core/steps.js';
import { projectNameOf, renderMarkdownReport } from '../free/report-md.js';

export interface CiSummaryResult {
  file: string;
  markdown: string;
  headline: string;
  /** Lines for the CI log (the Azure DevOps upload command among them). */
  log: string[];
}

export function writeCiSummary(projectDir: string, env: NodeJS.ProcessEnv = process.env): CiSummaryResult {
  const at = (p: string) => path.resolve(projectDir, p);
  const outDir = at(env.FICUSROOT_REPORT_DIR || 'ficusroot-report');
  const resultsFile = at(env.PLAYWRIGHT_JSON_OUTPUT_FILE || path.join(outDir, 'results.json'));
  const stepsFile = at(env.FICUSROOT_STEPS_FILE || path.join(outDir, 'steps.json'));
  const projectName = projectNameOf(projectDir);

  let markdown: string;
  let headline: string;
  if (fs.existsSync(resultsFile)) {
    const report = JSON.parse(fs.readFileSync(resultsFile, 'utf8')) as PwReport;
    mergeSteps(report, stepsFile, projectDir);
    const summary = parseReport(report);
    markdown = renderMarkdownReport(summary, { projectName, projectDir, ciArtifact: env.FICUSROOT_ARTIFACT || undefined, footer: 'plain' });
    headline = summaryLine(summary);
  } else {
    headline = 'no test results';
    markdown = [
      `# Test report: ${projectName}`,
      '',
      `**⚠️ No test results.** Playwright did not write \`${path.relative(projectDir, resultsFile).split(path.sep).join('/')}\`, so the tests probably could not start.`,
      '',
      'Open the log of the **Run Playwright tests** step. Common causes: a failed install, an error in `playwright.config`, or the app under test not being reachable from the CI machine.',
      '',
    ].join('\n');
  }

  fs.mkdirSync(outDir, { recursive: true });
  const file = path.join(outDir, 'summary.md');
  fs.writeFileSync(file, markdown);
  const log = [`FicusRoot summary: ${headline}. Saved ${file}`];
  if (env.GITHUB_STEP_SUMMARY) fs.appendFileSync(env.GITHUB_STEP_SUMMARY, `${markdown}\n`);
  if (env.TF_BUILD) log.push(`##vso[task.uploadsummary]${file}`);
  return { file, markdown, headline, log };
}

const isMain = !!process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  try {
    for (const line of writeCiSummary(process.cwd()).log) process.stdout.write(`${line}\n`);
  } catch (e) {
    process.stdout.write(`FicusRoot summary could not be created: ${e instanceof Error ? e.message : String(e)}\n`);
  }
}
