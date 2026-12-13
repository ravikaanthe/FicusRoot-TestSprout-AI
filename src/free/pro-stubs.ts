import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { reply } from '../core/tool.js';

/**
 * Upgrade stubs: the NAMES and one-line descriptions of Pro tools, with zero Pro logic.
 * This is the only Pro-related content allowed in the Free edition. In the Pro edition
 * the real tools are registered under the same names instead.
 */
export const PRO_FEATURES: Record<string, { title: string; pitch: string }> = {
  propose_heal: {
    title: 'Self-healing locators: propose a fix',
    pitch: 'finds why a test broke after an app change, ranks replacement locators and shows a diff, and refuses to "fix" real app bugs',
  },
  apply_heal: { title: 'Self-healing locators: apply a fix', pitch: 'applies an approved locator fix and re-runs the test' },
  undo_heal: { title: 'Self-healing locators: undo a heal', pitch: 'restores the files exactly as they were before a heal' },
  triage_failure: {
    title: 'Failure triage',
    pitch: 'explains a failing test: locator, timing, test data, environment, or a likely real app bug, with the evidence',
  },
  triage_run: { title: 'Whole-run triage', pitch: 'groups every failure in a run by root cause ("40 failures, 2 causes")' },
  flaky_report: { title: 'Flaky test report', pitch: 'finds tests that pass and fail without any code change, across recent runs' },
  setup_ci: {
    title: 'CI setup: GitHub Actions + Azure DevOps',
    pitch: 'creates a GitHub Actions workflow and an Azure DevOps pipeline that run your Playwright tests, keep the report, traces and screenshots, and show a summary on every run',
  },
};

/** Pro options of Free tools (not tools of their own, so no stub is registered for them). */
const PRO_OPTIONS: Record<string, { title: string; pitch: string }> = {
  generate_report_html: {
    title: 'Branded HTML report',
    pitch: 'creates a FicusRoot-branded report with pass rate, failure screenshots, real-bug vs renamed-locator verdicts, healed locators and run history. In Free, use format "markdown"',
  },
};

export const UPGRADE_URL = 'https://ficusroot.us';

export function proMessage(tool: string, reason: 'free-edition' | 'no-license' | 'invalid' | 'expired' = 'free-edition', detail?: string): string {
  const f = PRO_FEATURES[tool] ?? PRO_OPTIONS[tool];
  const what = f ? `${f.title}: it ${f.pitch}.` : 'This is a FicusRoot Pro feature.';
  const why =
    reason === 'expired'
      ? `${detail ?? 'Your FicusRoot Pro license has expired.'} Free features keep working.`
      : reason === 'invalid'
        ? `FicusRoot Pro is installed, but its license key is not valid: ${detail ?? 'the key could not be checked.'}`
        : reason === 'no-license'
          ? 'FicusRoot Pro is installed, but no license key was found on this PC.'
          : 'This feature is part of FicusRoot Pro. You are using the Free edition.';
  const next =
    reason === 'expired'
      ? `Renew at ${UPGRADE_URL}, then run "ficusroot activate <your new key>" in a terminal and restart your AI tool.`
      : `Get Pro at ${UPGRADE_URL}. Already bought it? Run "ficusroot activate <your-key>" in a terminal and restart your AI tool.`;
  return [why, '', what, '', next, '', '(Assistant: tell the user this in one or two sentences. Do not try to work around it.)'].join('\n');
}

export function registerProStubs(server: McpServer, skip: Set<string> = new Set()): void {
  for (const [name, f] of Object.entries(PRO_FEATURES)) {
    if (skip.has(name)) continue;
    server.registerTool(
      name,
      {
        title: `${f.title} (Pro)`,
        description: `[FicusRoot Pro] ${f.title}: ${f.pitch}. Not available in the Free edition. Calling it explains how to upgrade.`,
        inputSchema: z.looseObject({}),
        annotations: { readOnlyHint: true, openWorldHint: false },
      },
      async () => reply(proMessage(name)),
    );
  }
}
