import fs from 'node:fs';
import path from 'node:path';
import { loadRun, previousRun } from '../core/history.js';
import type { RunSummary, TestOutcome, TestStepInfo } from '../core/results.js';

const ICON: Record<TestOutcome['status'], string> = {
  passed: '✅ Passed',
  failed: '❌ Failed',
  timedOut: '⏱️ Timed out',
  interrupted: '⛔ Interrupted',
  flaky: '🔁 Flaky',
  skipped: '⏭️ Skipped',
};
const cell = (s: string) => s.replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
const secs = (ms: number) => `${(ms / 1000).toFixed(1)}s`;
/** Inline code that survives backticks in the text. */
const code = (s: string) => (s.includes('`') ? `\`\` ${s} \`\`` : `\`${s}\``);
const isFailure = (t: TestOutcome) => t.status === 'failed' || t.status === 'timedOut' || t.status === 'interrupted';
const keyOf = (t: TestOutcome) => `${t.file}|${t.fullTitle}|${t.project ?? ''}`;
/** Collapse the full list in chat tools when the run is large. */
const COLLAPSE_ALL_TESTS_AFTER = 25;

export interface MarkdownReportOptions {
  projectName: string;
  /** Used to show attachment paths relative to the project. */
  projectDir?: string;
  /** The run before this one, for "what changed". */
  previous?: RunSummary;
  /** Only used when the run has no start time: the report shows when the run started, not when the report was made. */
  generatedAt?: Date;
  /** In a CI run: the name of the artifact that holds screenshots and traces (shown next to their paths). */
  ciArtifact?: string;
  /** "upsell" (default) mentions what Pro adds; "plain" only says FicusRoot made it (CI summaries). */
  footer?: 'upsell' | 'plain';
}

/** The deepest step that has an error, with its number ("4" or "2.3"). */
export function failedStepOf(steps: TestStepInfo[] | undefined): { step: TestStepInfo; number: string } | undefined {
  if (!steps) return undefined;
  for (let i = 0; i < steps.length; i++) {
    const st = steps[i]!;
    const inner = failedStepOf(st.steps);
    if (inner) return { step: inner.step, number: `${i + 1}.${inner.number}` };
    if (st.error) return { step: st, number: `${i + 1}` };
  }
  return undefined;
}

function where(t: TestOutcome): string {
  return t.error?.location ? `${path.basename(t.error.location.file)}:${t.error.location.line}` : `${t.file}${t.line ? `:${t.line}` : ''}`;
}

function rel(file: string, projectDir?: string): string {
  if (!projectDir) return file.split(path.sep).join('/');
  const r = path.relative(projectDir, file);
  return (r && !r.startsWith('..') && !path.isAbsolute(r) ? r : file).split(path.sep).join('/');
}

function failureBlock(t: TestOutcome, o: MarkdownReportOptions): string[] {
  const meta = [code(where(t)), t.project ? `project ${code(t.project)}` : '', t.retries ? `${t.retries} retr${t.retries === 1 ? 'y' : 'ies'}` : '', secs(t.durationMs)].filter(Boolean);
  const out = [`### ${ICON[t.status]}: ${t.fullTitle}`, meta.join(' · '), ''];
  const step = failedStepOf(t.steps);
  if (step) out.push(`**Failed at step ${step.number}:** ${step.step.title}${step.step.location ? ` (${code(`${step.step.location.file}:${step.step.location.line}`)})` : ''}`, '');
  const msg = (t.error?.message ?? 'No error message').split('\n').slice(0, 12).join('\n');
  out.push('<details><summary>Error</summary>', '', '```', msg, ...(t.error?.snippet ? ['', t.error.snippet] : []), '```', '', '</details>', '');
  const shot = t.attachments.find((a) => a.contentType === 'image/png' && a.path);
  const trace = t.attachments.find((a) => a.name === 'trace' && a.path);
  const line = t.line ?? (t.error?.location && path.basename(t.error.location.file) === path.basename(t.file) ? t.error.location.line : undefined);
  const inArtifact = o.ciArtifact ? ` (in the ${code(o.ciArtifact)} artifact of this run)` : '';
  if (shot?.path) out.push(`- Screenshot: ${code(rel(shot.path, o.projectDir))}${inArtifact}`);
  if (trace?.path) out.push(`- Trace: ${code(`npx playwright show-trace "${rel(trace.path, o.projectDir)}"`)}${o.ciArtifact ? `, after downloading the ${code(o.ciArtifact)} artifact` : ''}`);
  out.push(`- Run only this test: ${code(`npx playwright test ${t.file}${line ? `:${line}` : ''}${t.project ? ` --project=${t.project}` : ''}`)}`, '');
  return out;
}

function changes(s: RunSummary, prev: RunSummary): string[] {
  const before = new Map(prev.tests.map((t) => [keyOf(t), t]));
  const was = (t: TestOutcome) => before.get(keyOf(t));
  const newly = s.tests.filter((t) => isFailure(t) && was(t) && !isFailure(was(t)!));
  const fixed = s.tests.filter((t) => !isFailure(t) && t.status !== 'skipped' && was(t) && isFailure(was(t)!));
  const still = s.tests.filter((t) => isFailure(t) && was(t) && isFailure(was(t)!));
  const added = s.tests.filter((t) => !before.has(keyOf(t)));
  const now = new Set(s.tests.map(keyOf));
  const removed = prev.tests.filter((t) => !now.has(keyOf(t)));
  if (!newly.length && !fixed.length && !still.length && !added.length && !removed.length) return ['', '## Since the previous run', '', 'No changes: every test has the same result as last time.'];
  const out = ['', '## Since the previous run', ''];
  const list = (label: string, ts: TestOutcome[]) => {
    if (!ts.length) return;
    out.push(`**${label} (${ts.length})**`, ...ts.slice(0, 15).map((t) => `- ${t.fullTitle}`), ...(ts.length > 15 ? [`- …and ${ts.length - 15} more`] : []), '');
  };
  list('🆕 Newly failing', newly);
  list('✅ Fixed', fixed);
  list('❌ Still failing', still);
  // Not "new" / "removed": after running a single spec, the other tests are simply not in that run.
  list('➕ Not in the previous run', added);
  list('➖ Not run this time', removed);
  return out;
}

function byFile(s: RunSummary): string[] {
  const files = new Map<string, { passed: number; failed: number; flaky: number; skipped: number; ms: number }>();
  for (const t of s.tests) {
    const f = files.get(t.file) ?? { passed: 0, failed: 0, flaky: 0, skipped: 0, ms: 0 };
    if (t.status === 'passed') f.passed++;
    else if (t.status === 'flaky') f.flaky++;
    else if (t.status === 'skipped') f.skipped++;
    else f.failed++;
    f.ms += t.durationMs;
    files.set(t.file, f);
  }
  if (files.size < 2) return [];
  const rows = [...files.entries()].sort((a, b) => b[1].failed - a[1].failed || a[0].localeCompare(b[0]));
  return [
    '',
    '## By file',
    '',
    '| File | Passed | Failed | Flaky | Skipped | Time |',
    '|---|---:|---:|---:|---:|---:|',
    ...rows.map(([file, f]) => `| ${f.failed ? '❌' : f.flaky ? '🔁' : '✅'} ${cell(file)} | ${f.passed} | ${f.failed} | ${f.flaky} | ${f.skipped} | ${secs(f.ms)} |`),
  ];
}

/** The Free edition's team report: a clean Markdown summary that reads well in GitHub, Teams, Slack and Jira. */
export function renderMarkdownReport(s: RunSummary, opts: MarkdownReportOptions): string {
  const started = s.startTime ? new Date(s.startTime) : undefined;
  const at = (started && !Number.isNaN(started.getTime()) ? started : (opts.generatedAt ?? new Date())).toISOString().slice(0, 16).replace('T', ' ');
  const rate = s.total ? Math.round(((s.passed + s.flaky) / Math.max(1, s.total - s.skipped)) * 100) : 0;
  const headline =
    s.total === 1 && s.failed ? '❌ The test failed'
    : s.total === 1 && s.passed ? '✅ The test passed'
    : s.failed ? `❌ ${s.failed} of ${s.total} tests failed`
    : s.flaky ? `🔁 All passed, ${s.flaky} flaky`
    : s.total ? `✅ All ${s.total} tests passed`
    : '⚠️ No tests ran';
  const prevRate = opts.previous && opts.previous.total ? Math.round(((opts.previous.passed + opts.previous.flaky) / Math.max(1, opts.previous.total - opts.previous.skipped)) * 100) : undefined;
  const delta = prevRate === undefined ? '' : rate === prevRate ? ' (same as last run)' : ` (${rate > prevRate ? '▲' : '▼'} ${Math.abs(rate - prevRate)} pts vs last run)`;
  const out = [
    `# Test report: ${opts.projectName}`,
    '',
    `**${headline}** · pass rate ${rate}%${delta} · run took ${secs(s.durationMs)} · ${at} UTC`,
    '',
    '| Total | Passed | Failed | Flaky | Skipped | Run time |',
    '|---:|---:|---:|---:|---:|---:|',
    `| ${s.total} | ${s.passed} | ${s.failed} | ${s.flaky} | ${s.skipped} | ${secs(s.durationMs)} |`,
  ];
  if (opts.previous) out.push(...changes(s, opts.previous));

  const failing = s.tests.filter(isFailure);
  if (failing.length) {
    out.push('', `## Needs attention (${failing.length})`, '');
    for (const t of failing) out.push(...failureBlock(t, opts));
  }
  const flaky = s.tests.filter((t) => t.status === 'flaky');
  if (flaky.length) {
    out.push('', `## Flaky in this run (${flaky.length})`, '', 'These passed only after a retry. Fix the wait (web-first assertions, the response they depend on), not the retry count.', '');
    for (const t of flaky) {
      const first = t.error?.message.split('\n').find((l) => l.trim())?.trim();
      out.push(`- **${t.fullTitle}** ${code(where(t))}${first ? `: ${cell(first.slice(0, 160))}` : ''}`);
    }
  }
  if (s.globalErrors.length) out.push('', '## Errors outside tests', '', ...s.globalErrors.map((e) => `- ${cell(e.split('\n')[0] ?? e)}`));
  out.push(...byFile(s));
  const slowest = [...s.tests].filter((t) => t.status !== 'skipped').sort((a, b) => b.durationMs - a.durationMs).slice(0, 5);
  if (slowest.length > 1) {
    out.push('', '## Slowest tests', '', '| Test | Duration |', '|---|---:|', ...slowest.map((t) => `| ${cell(t.fullTitle)} | ${secs(t.durationMs)} |`));
  }
  const all = ['| Status | Test | Duration |', '|---|---|---:|', ...s.tests.map((t) => `| ${ICON[t.status]} | ${cell(t.fullTitle)} | ${secs(t.durationMs)} |`)];
  out.push('', '## All tests', '');
  if (s.tests.length > COLLAPSE_ALL_TESTS_AFTER) out.push(`<details><summary>Show all ${s.tests.length} tests</summary>`, '', ...all, '', '</details>');
  else out.push(...all);
  out.push(
    '',
    '---',
    opts.footer === 'plain'
      ? '_Generated by FicusRoot Test Toolkit for Playwright · [ficusroot.us](https://ficusroot.us)_'
      : '_Generated by FicusRoot Test Toolkit for Playwright · [ficusroot.us](https://ficusroot.us) · FicusRoot Pro adds failures grouped by root cause, flaky vs broken across runs, a real-bug vs renamed-locator verdict, self-healing and the branded HTML report._',
    '',
  );
  return out.join('\n');
}

/** Project name for report titles: package.json "name", else the folder name. */
export function projectNameOf(projectDir: string): string {
  try {
    const pkg = JSON.parse(fs.readFileSync(path.join(projectDir, 'package.json'), 'utf8')) as { name?: string };
    if (pkg.name) return pkg.name;
  } catch {
    /* folder name is fine */
  }
  return path.basename(projectDir);
}

/**
 * Builds the Markdown report of a run (default: the latest), compared with the run before it.
 * Pass footer "plain" in the Pro edition: Pro users should not be told what Pro adds.
 */
export function markdownReportFor(projectDir: string, resultsPath?: string, footer: MarkdownReportOptions['footer'] = 'upsell'): string {
  const run = loadRun(projectDir, resultsPath);
  return renderMarkdownReport(run.summary, { projectName: projectNameOf(projectDir), projectDir, previous: previousRun(projectDir, run.path), footer });
}
