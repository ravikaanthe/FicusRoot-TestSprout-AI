import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';

/**
 * MCP prompts: the portable version of our Claude Code skills. Any MCP client
 * (Copilot, Cursor, …) can show these as ready-made workflows.
 */
const user = (text: string) => ({ messages: [{ role: 'user' as const, content: { type: 'text' as const, text } }] });

export function registerFreePrompts(server: McpServer): void {
  server.registerPrompt(
    'explore-and-create-test',
    {
      title: 'Explore the app and create a test',
      description: 'Describe a scenario in plain English and get a passing Playwright test with verified, best-practice locators.',
      argsSchema: {
        url: z.string().describe('Start URL, e.g. http://localhost:5179/'),
        scenario: z.string().describe('What the test should do, e.g. "log in and add a backpack to the cart"'),
        projectDir: z.string().describe('Absolute path of the Playwright project'),
      },
    },
    ({ url, scenario, projectDir }) =>
      user(`Create a Playwright test for this scenario using the FicusRoot tools.

Scenario: ${scenario}
Start URL: ${url}
Project: ${projectDir}

Workflow:
1. explore_page on the start URL. Read the elements and use their verified "best" locators. Never invent locators.
2. Build the steps one page at a time with explore_flow (always send ALL steps from the beginning). After each page, read the returned snapshot to pick the next locators.
3. End with real assertions (expectVisible / expectText / expectUrl) that prove the scenario worked, not just that a page loaded. For counts and totals use expectText with exact: true, so "1" does not also pass for "10".
4. write_spec with mode "propose", show me the diff, then write_spec with mode "apply".
5. run_tests on the new spec. If it fails, read the error, fix the steps, and repeat (at most 3 times). Report the final result.

Rules: only role/label/placeholder/testid/text locators, no fixed waits, use {{env.NAME}} for passwords or other secrets and pass projectDir to explore_flow, which reads the values from the project's .env file. Never ask me to type a password into the chat.`),
  );

  server.registerPrompt(
    'scaffold-framework',
    {
      title: 'Set up a Playwright framework',
      description: 'Create a complete Playwright framework (config, environments, Page Objects, fixtures, login setup) in a project folder.',
      argsSchema: {
        projectDir: z.string().describe('Absolute path of the project folder'),
        baseUrl: z.string().describe('URL of the app under test, e.g. http://localhost:3000'),
      },
    },
    ({ projectDir, baseUrl }) =>
      user(`Set up a Playwright test framework with FicusRoot.

Project folder: ${projectDir}
App URL (dev): ${baseUrl}

1. Ask me (once, briefly) whether I need other environments (e.g. staging) and whether the app needs a login. If it does, use explore_page on the login page to find the exact field labels and button name for authSetup.
2. scaffold_framework with mode "propose" and show me the file list and anything it skipped.
3. After I agree, run scaffold_framework with mode "apply", then tell me the next steps it returned.
4. If I say yes, run the smoke test with run_tests.`),
  );

  server.registerPrompt(
    'team-report',
    {
      title: 'Team report of the latest test run',
      description: 'A report of the latest Playwright run that the whole team can read: what failed and where, what changed since the last run, and flaky tests.',
      argsSchema: {
        projectDir: z.string().describe('Absolute path of the Playwright project'),
        format: z.string().optional().describe('"markdown" (paste into Teams, Slack, GitHub, Jira) or "html" (a file to share). Default: html, falling back to markdown'),
      },
    },
    ({ projectDir, format }) =>
      user(`Create a team report of my latest Playwright run in ${projectDir} with FicusRoot.

1. If there is no recent run (generate_report says "No test results found yet"), run_tests first.
2. generate_report with format "${/^m/i.test(format ?? '') ? 'markdown' : 'html'}".${/^m/i.test(format ?? '') ? '' : ' If it says the HTML report is not available in this edition, use format "markdown" instead, and tell me so in one sentence.'}
3. Give me the report's file path, then a five-line summary I can paste: the headline (passed / failed / pass rate and the change since the last run), each failure with the step where it failed, what changed since the previous run, and any flaky tests.

Do not re-run the tests if a recent run exists, and never include passwords or tokens.`),
  );
}
