import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { withPage } from '../core/browser.js';
import { maskValues, projectEnv, secretValues } from '../core/env.js';
import { describeStep, executeStep, shortError } from '../core/executor.js';
import { detectProject, resolveProjectDir, safeJoin } from '../core/project.js';
import { runPlaywright } from '../core/runner.js';
import { summaryLine } from '../core/results.js';
import { assertUrlAllowed } from '../core/safety.js';
import { takeSnapshot } from '../core/snapshot.js';
import { applyPlan, planSpec, stepSchema } from '../core/specwriter.js';
import { guarded, reply } from '../core/tool.js';
import { log } from '../core/log.js';
import { getHtmlReporter } from '../core/report-hooks.js';
import { proMessage } from './pro-stubs.js';
import { markdownReportFor } from './report-md.js';
import { planScaffold } from './scaffold.js';

const LOCATOR_RULES =
  'Locators are data, not code: {by:"role",role,name} | {by:"label",value} | {by:"placeholder",value} | {by:"text",value} | {by:"testid",value}. ' +
  'Prefer role+name, then label, then placeholder, then test id, then text. CSS, XPath and fixed waits are not supported on purpose.';

const modeField = z
  .enum(['propose', 'apply'])
  .default('propose')
  .describe('"propose" returns the files and a diff and writes nothing. "apply" writes them. Always propose first and show the user the diff.');

/** The Pro branded HTML report, when the Pro edition installed it. Never fails the calling tool. */
function brandedReport(projectDir: string, resultsPath?: string): string | undefined {
  const reporter = getHtmlReporter();
  if (!reporter) return undefined;
  try {
    return reporter(projectDir, { resultsPath });
  } catch (e) {
    log.warn('Could not create the FicusRoot HTML report', e);
    return undefined;
  }
}

export function registerFreeTools(server: McpServer): void {
  // ── generate_report ───────────────────────────────────────────────────────
  server.registerTool(
    'generate_report',
    {
      title: 'Create a team test report',
      description:
        'Creates a report of a test run that the whole team can read. "markdown" (Free): a clean summary for GitHub, Teams, Slack or Jira. ' +
        '"html" (FicusRoot Pro): a branded, self-contained HTML report with pass rate, failures with screenshots, a real-bug vs renamed-locator ' +
        'verdict for every failure, failures grouped by root cause (who should act), flaky vs broken tests across runs, every test step, healed locators and run history. The Markdown report also shows what changed since the previous run. HTML works offline and can be emailed. Uses the latest run from run_tests unless resultsPath is given.',
      inputSchema: {
        projectDir: z.string().min(1),
        format: z.enum(['html', 'markdown']).default('html'),
        resultsPath: z.string().optional().describe('Playwright JSON results file (default: latest run)'),
        title: z.string().optional().describe('Report title (default: "Test Run Report")'),
        outputPath: z.string().optional().describe('Where to write it, relative to the project (default: ficusroot-report/)'),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
    },
    async (args) =>
      guarded('generate_report', async () => {
        const dir = resolveProjectDir(args.projectDir);
        if (args.format === 'html') {
          const reporter = getHtmlReporter();
          if (!reporter) return reply(proMessage('generate_report_html'));
          const file = reporter(dir, { resultsPath: args.resultsPath, title: args.title, outputPath: args.outputPath });
          return reply(`FicusRoot report created: ${file}\nTell the user to open it (double-click the file). It is a single file that works offline and can be emailed.`, { report: file });
        }
        // The Pro edition installs the HTML reporter: then the Markdown footer must not advertise Pro.
        const md = markdownReportFor(dir, args.resultsPath, getHtmlReporter() ? 'plain' : 'upsell');
        const out = args.outputPath ? safeJoin(dir, args.outputPath) : path.join(dir, 'ficusroot-report', 'summary.md');
        fs.mkdirSync(path.dirname(out), { recursive: true });
        fs.writeFileSync(out, md);
        return reply(`Markdown report created: ${out}\n\n${md}`, { report: out });
      }),
  );

  // ── scaffold_framework ────────────────────────────────────────────────────
  server.registerTool(
    'scaffold_framework',
    {
      title: 'Scaffold a Playwright framework',
      description:
        'Sets up a complete Playwright test framework in a project folder: playwright.config.ts with environments (dev/staging/…), ' +
        'Page Objects (pages/), fixtures, a first smoke test, optional login setup (storageState), .env.example, .gitignore and npm scripts. ' +
        'It only ADDS missing files and never changes existing ones (it lists what it skipped plus manual suggestions). ' +
        'Call with mode "propose" first, show the user the file list, then call again with mode "apply".',
      inputSchema: {
        projectDir: z.string().min(1).describe('Absolute path of the test project folder (created if it does not exist)'),
        baseUrl: z.string().url().describe('URL of the app under test for the "dev" environment, e.g. http://localhost:3000'),
        environments: z.record(z.string(), z.string().url()).optional().describe('Extra environments, e.g. {"staging":"https://staging.example.com"}'),
        usePageObjects: z.boolean().default(true),
        authSetup: z
          .object({
            loginPath: z.string().describe('e.g. "/login"'),
            usernameLabel: z.string().describe('Label of the username field, e.g. "Username"'),
            passwordLabel: z.string().describe('Label of the password field, e.g. "Password"'),
            submitButtonName: z.string().describe('Text of the login button, e.g. "Log in"'),
            successUrlContains: z.string().describe('Part of the URL after a successful login, e.g. "/dashboard"'),
          })
          .optional()
          .describe('Adds tests/auth.setup.ts that logs in once (credentials from .env) and reuses the session'),
        mode: modeField,
      },
      annotations: { destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async (args) =>
      guarded('scaffold_framework', async () => {
        // A new folder is only created on apply: a proposal never writes anything, not even an empty folder.
        const plan = planScaffold(args);
        if (args.mode === 'apply') {
          fs.mkdirSync(path.resolve(args.projectDir), { recursive: true });
          const written = applyPlan(path.resolve(args.projectDir), plan.files);
          return reply(
            `Framework created: ${written.length} file(s) added, ${plan.skipped.length} left untouched.\nNext steps:\n${plan.nextSteps.map((s, i) => `${i + 1}. ${s}`).join('\n')}`,
            { written, skipped: plan.skipped, suggestions: plan.suggestions, nextSteps: plan.nextSteps },
          );
        }
        return reply(
          `Proposed framework: ${plan.files.length} new file(s), ${plan.skipped.length} existing item(s) left untouched. Nothing has been written yet. Show the user this list, then call again with mode "apply".`,
          {
            newFiles: plan.files.map((f) => ({ path: f.path, content: f.content })),
            skipped: plan.skipped,
            suggestions: plan.suggestions,
            nextSteps: plan.nextSteps,
          },
        );
      }),
  );

  // ── explore_page ──────────────────────────────────────────────────────────
  server.registerTool(
    'explore_page',
    {
      title: 'Explore a web page',
      description:
        'Opens a URL in a real browser and returns the page title, a compact accessibility snapshot, and every interactive element with the ' +
        'BEST verified locator (unique on the page) plus alternatives and a reason. Use this before writing a test so locators are real, not guessed. ' +
        'Only hosts in FICUSROOT_ALLOWED_HOSTS (default: localhost) can be opened. ' +
        LOCATOR_RULES,
      inputSchema: {
        url: z.string().min(1).describe('Full URL, e.g. http://localhost:5179/'),
        storageState: z.string().optional().describe('Path to a Playwright storageState file to start logged in'),
        maxElements: z.number().int().min(5).max(150).default(60),
      },
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async (args) =>
      guarded('explore_page', async () => {
        const url = assertUrlAllowed(args.url);
        const snap = await withPage({ storageState: args.storageState }, async (page) => {
          await page.goto(url.toString());
          return takeSnapshot(page, args.maxElements);
        });
        const usable = snap.elements.filter((e) => e.best).length;
        return reply(`"${snap.title}" at ${snap.url}: ${snap.elements.length} elements, ${usable} with a verified unique locator.`, snap);
      }),
  );

  // ── explore_flow ──────────────────────────────────────────────────────────
  server.registerTool(
    'explore_flow',
    {
      title: 'Try a user flow in the browser',
      description:
        'Opens the URL, then performs the steps in order in a fresh browser (click, fill, select, check, press, goto, and expect* checks). ' +
        'Returns the result of every step and an accessibility snapshot of the page where it stopped. Use it to discover the next page of a ' +
        'scenario: run the steps so far, read the snapshot, add the next steps, and repeat. Each call starts from scratch, so always send ALL steps. ' +
        'Secrets: never ask for a password. Write {{env.NAME}} as the value and pass projectDir: the value is read from the ' +
        '.env file in that folder (or from an environment variable) and is not returned. ' +
        LOCATOR_RULES,
      inputSchema: {
        url: z.string().min(1).describe('Starting URL'),
        steps: z.array(stepSchema).max(60),
        projectDir: z.string().min(1).optional().describe('Absolute path of the test project: {{env.NAME}} values are read from its .env file'),
        storageState: z.string().optional(),
        snapshotAfterEachStep: z.boolean().default(false).describe('Also return element lists after every step (bigger output)'),
      },
      annotations: { readOnlyHint: false, openWorldHint: true },
    },
    async (args) =>
      guarded('explore_flow', async () => {
        const start = assertUrlAllowed(args.url);
        const env = projectEnv(args.projectDir);
        const typed = args.steps.flatMap((s) => (s.action === 'fill' || s.action === 'select' ? [{ value: s.value, field: JSON.stringify(s.locator) }] : []));
        const secrets = secretValues(typed, env);
        const raw = await withPage({ storageState: args.storageState }, async (page) => {
          await page.goto(start.toString());
          const results: Array<{ step: number; did: string; ok: boolean; error?: string; urlAfter: string; elements?: unknown }> = [];
          for (const [i, step] of args.steps.entries()) {
            try {
              await executeStep(page, step, start.toString(), env);
              const entry: (typeof results)[number] = { step: i + 1, did: describeStep(step), ok: true, urlAfter: page.url() };
              if (args.snapshotAfterEachStep) entry.elements = (await takeSnapshot(page, 40)).elements;
              results.push(entry);
            } catch (e) {
              results.push({ step: i + 1, did: describeStep(step), ok: false, error: shortError(e), urlAfter: page.url() });
              break;
            }
          }
          return { results, finalPage: await takeSnapshot(page) };
        });
        const result = maskValues(raw, secrets);
        const failed = result.results.find((r) => !r.ok);
        const summary = failed
          ? `Stopped at step ${failed.step} (${failed.did}): ${failed.error?.split('\n')[0]}. The snapshot shows the page at that moment, so pick a locator from it.`
          : `All ${result.results.length} steps passed. Now on "${result.finalPage.title}" (${result.finalPage.url}).`;
        return reply(summary, result);
      }),
  );

  // ── write_spec ────────────────────────────────────────────────────────────
  server.registerTool(
    'write_spec',
    {
      title: 'Write a Playwright test',
      description:
        'Turns structured steps (the same format as explore_flow) into a clean, runnable Playwright spec that follows best practices: ' +
        'user-facing locators, auto-waiting, web-first assertions and no fixed waits. Follows the project conventions it detects (test folder, baseURL, ' +
        'custom fixtures, Page Objects in pages/). With Page Objects on, give each element a pageObject (e.g. "LoginPage") and an element name. ' +
        'Existing Page Objects are never rewritten. At least one expect* step is required. Use mode "propose" (diff only) first, then "apply". ' +
        LOCATOR_RULES,
      inputSchema: {
        projectDir: z.string().min(1).describe('Absolute path of the Playwright project'),
        testName: z.string().min(3).describe('Readable test name, e.g. "user can add an item to the cart"'),
        fileName: z.string().optional().describe('Spec file name without extension (default: derived from testName)'),
        describe: z.string().optional().describe('Optional test.describe group name'),
        steps: z.array(stepSchema).min(1).max(80),
        usePageObjects: z.boolean().optional().describe('Default: on when the project has a pages/ folder'),
        mode: modeField,
      },
      annotations: { destructiveHint: false, openWorldHint: false },
    },
    async (args) =>
      guarded('write_spec', async () => {
        const project = detectProject(args.projectDir);
        const plan = planSpec({ project, ...args });
        if (args.mode === 'apply') {
          const written = applyPlan(project.dir, plan.files);
          return reply(`Wrote ${written.join(', ') || 'nothing (no changes)'}. Run it with run_tests (spec: "${plan.specPath}").`, {
            written,
            specPath: plan.specPath,
            notes: plan.notes,
          });
        }
        return reply(
          `Proposed ${plan.files.filter((f) => f.willWrite).length} file(s). Nothing written yet. Show the user the diff, then call again with mode "apply".`,
          { specPath: plan.specPath, files: plan.files.map((f) => ({ path: f.path, existed: f.existed, willWrite: f.willWrite, diff: f.diff })), notes: plan.notes },
        );
      }),
  );

  // ── run_tests ─────────────────────────────────────────────────────────────
  server.registerTool(
    'run_tests',
    {
      title: 'Run Playwright tests',
      description:
        "Runs Playwright tests in a project with the project's own Playwright version and config, and returns structured results: counts, " +
        'and for each failing test its error message, failing line and trace/screenshot paths. The raw results are saved under .ficusroot/runs ' +
        'for reports and flaky-test detection. It also creates Playwright\'s HTML report (path in "htmlReport"): always tell the user where it is ' +
        'and that "npx playwright show-report" opens it. Set headed=true when the user wants to WATCH the browser run. ' +
        'Use after write_spec to check the new test passes, and fix and re-run until it is green.',
      inputSchema: {
        projectDir: z.string().min(1),
        spec: z.string().optional().describe('Spec file or folder relative to the project, e.g. "tests/cart.spec.ts"'),
        grep: z.string().optional().describe('Only run tests whose title matches'),
        project: z.string().optional().describe('Playwright project name, e.g. "chromium"'),
        timeoutSeconds: z.number().int().min(10).max(3600).default(300),
        headed: z.boolean().default(false).describe('Show the browser window so the user can watch the test run (one test at a time)'),
      },
      annotations: { readOnlyHint: false, openWorldHint: true },
    },
    async (args) =>
      guarded('run_tests', async () => {
        const dir = resolveProjectDir(args.projectDir);
        if (args.spec) safeJoin(dir, args.spec);
        const run = await runPlaywright({
          projectDir: dir,
          spec: args.spec,
          grep: args.grep,
          project: args.project,
          headed: args.headed,
          timeoutMs: args.timeoutSeconds * 1000,
        });
        const failing = run.tests.filter((t) => t.status !== 'passed' && t.status !== 'skipped');
        const ficusrootReport = run.total ? brandedReport(dir, run.resultsPath) : undefined;
        const summary =
          run.total === 0
            ? `No tests ran. ${run.globalErrors[0] ?? 'Check the spec path or grep.'}`
            : `${summaryLine(run)}.${failing.length ? ` Failing: ${failing.map((t) => `"${t.title}"`).join(', ')}.` : ' All green.'}` +
              (ficusrootReport ? `\nFicusRoot report: ${ficusrootReport}  (tell the user to open this file)` : '') +
              (run.htmlReport ? `\nPlaywright report (traces): ${run.htmlReport}  (open it with: npx playwright show-report)` : '');
        return reply(summary, {
          ficusrootReport,
          htmlReport: run.htmlReport,
          passed: run.passed,
          failed: run.failed,
          flaky: run.flaky,
          skipped: run.skipped,
          durationMs: run.durationMs,
          resultsPath: run.resultsPath,
          globalErrors: run.globalErrors,
          failing: failing.map((t) => ({ title: t.fullTitle, file: t.file, line: t.line, status: t.status, error: t.error, attachments: t.attachments })),
          passedTests: run.tests.filter((t) => t.status === 'passed').map((t) => t.fullTitle),
          ...(run.total === 0 ? { outputTail: run.outputTail } : {}),
        });
      }),
  );
}
