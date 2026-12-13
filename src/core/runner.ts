import { spawn, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { UserFacingError } from './errors.js';
import { log } from './log.js';
import { parseReport, type PwReport, type RunSummary } from './results.js';
import { mergeSteps } from './steps.js';
import { redact, stripAnsi } from './redact.js';

export { mergeSteps } from './steps.js';

export interface RunOptions {
  projectDir: string;
  /** Spec file or folder, relative to the project. */
  spec?: string;
  grep?: string;
  project?: string;
  timeoutMs?: number;
  /** Extra environment variables for the run (e.g. DEMO_VERSION). */
  env?: Record<string, string>;
  /** Show the browser window while the tests run. */
  headed?: boolean;
  /** Per-test timeout override in ms (healing uses a short one so broken locators fail fast). */
  testTimeoutMs?: number;
}

export interface RunResult extends RunSummary {
  exitCode: number | null;
  timedOut: boolean;
  /** Where the raw JSON results were saved (used later by reports, triage and flaky detection). */
  resultsPath?: string;
  /** Playwright's HTML report for people to open (index.html). */
  htmlReport?: string;
  outputTail: string;
}

/** Finds the project's own Playwright CLI, so we run exactly the version the project uses. */
export function findPlaywrightCli(projectDir: string): string {
  try {
    return createRequire(path.join(projectDir, 'noop.js')).resolve('@playwright/test/cli');
  } catch {
    throw new UserFacingError(
      `Playwright is not installed in "${projectDir}".`,
      'Run "npm install -D @playwright/test" in that folder, or ask FicusRoot to scaffold a framework there first.',
    );
  }
}

const HISTORY_KEEP = 30;

export async function runPlaywright(opts: RunOptions): Promise<RunResult> {
  const cli = findPlaywrightCli(opts.projectDir);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ficusroot-run-'));
  const jsonFile = path.join(tmp, 'results.json');
  const stepsFile = path.join(tmp, 'steps.json');
  // json → for us (structured results); html → for people (a report they can open);
  // the FicusRoot step recorder → every step of every test, for the drill-down report.
  const recorder = path.join(path.dirname(fileURLToPath(import.meta.url)), 'step-reporter.cjs');
  const reporters = ['json', 'html', ...(fs.existsSync(recorder) && !recorder.includes(',') ? [recorder] : [])];
  const args = [cli, 'test', `--reporter=${reporters.join(',')}`];
  if (opts.spec) args.push(opts.spec);
  if (opts.grep) args.push('--grep', opts.grep);
  if (opts.project) args.push('--project', opts.project);
  if (opts.headed) args.push('--headed', '--workers=1');
  if (opts.testTimeoutMs) args.push(`--timeout=${opts.testTimeoutMs}`, '--retries=0');
  const htmlDir = path.join(opts.projectDir, 'playwright-report');

  log.info(`Running Playwright in ${opts.projectDir}`, { spec: opts.spec, grep: opts.grep });
  const child = spawn(process.execPath, args, {
    cwd: opts.projectDir,
    env: {
      ...process.env,
      ...opts.env,
      PLAYWRIGHT_JSON_OUTPUT_FILE: jsonFile,
      PLAYWRIGHT_JSON_OUTPUT_NAME: jsonFile,
      PLAYWRIGHT_HTML_OUTPUT_DIR: htmlDir,
      FICUSROOT_STEPS_FILE: stepsFile,
      PLAYWRIGHT_HTML_OPEN: 'never', // never block the AI waiting for a report server
      FORCE_COLOR: '0',
      NO_COLOR: '1',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  });

  let output = '';
  const keep = (b: Buffer) => {
    output = (output + b.toString()).slice(-20_000);
  };
  child.stdout.on('data', keep);
  child.stderr.on('data', keep);

  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    killTree(child.pid);
  }, opts.timeoutMs ?? 300_000);

  const exitCode: number | null = await new Promise((res) => {
    child.on('close', (code) => res(code));
    child.on('error', () => res(null));
  });
  clearTimeout(timer);

  let summary: RunSummary;
  let resultsPath: string | undefined;
  if (fs.existsSync(jsonFile)) {
    const report = JSON.parse(fs.readFileSync(jsonFile, 'utf8')) as PwReport;
    mergeSteps(report, stepsFile, opts.projectDir);
    summary = parseReport(report);
    resultsPath = saveHistory(opts.projectDir, JSON.stringify(report));
  } else {
    summary = { passed: 0, failed: 0, flaky: 0, skipped: 0, total: 0, durationMs: 0, tests: [], globalErrors: [] };
  }
  fs.rmSync(tmp, { recursive: true, force: true });

  const tail = redact(stripAnsi(output)).split('\n').slice(-40).join('\n');
  if (summary.total === 0 && summary.globalErrors.length === 0 && exitCode !== 0) {
    summary.globalErrors.push(timedOut ? 'The test run was stopped because it took too long.' : tail || 'Playwright exited without results.');
  }
  const htmlIndex = path.join(htmlDir, 'index.html');
  return { ...summary, exitCode, timedOut, resultsPath, htmlReport: fs.existsSync(htmlIndex) ? htmlIndex : undefined, outputTail: tail };
}

/** Keeps raw JSON of recent runs in <project>/.ficusroot/runs, used for reports and flaky detection. */
function saveHistory(projectDir: string, raw: string): string | undefined {
  try {
    const dir = path.join(projectDir, '.ficusroot', 'runs');
    fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, `run-${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
    fs.writeFileSync(file, raw);
    const all = fs.readdirSync(dir).filter((f) => f.startsWith('run-') && f.endsWith('.json')).sort();
    for (const old of all.slice(0, Math.max(0, all.length - HISTORY_KEEP))) fs.rmSync(path.join(dir, old), { force: true });
    return file;
  } catch (e) {
    log.warn('Could not save run history', e);
    return undefined;
  }
}

function killTree(pid: number | undefined): void {
  if (!pid) return;
  if (process.platform === 'win32') {
    spawnSync('taskkill', ['/pid', String(pid), '/T', '/F'], { windowsHide: true });
  } else {
    try {
      process.kill(pid, 'SIGTERM');
    } catch {
      /* already gone */
    }
  }
}
