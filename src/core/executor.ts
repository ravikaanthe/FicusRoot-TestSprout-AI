import { expect, type Page } from '@playwright/test';
import { resolve, toCode } from './locators.js';
import { assertUrlAllowed } from './safety.js';
import { redact } from './redact.js';
import { resolveValue } from './env.js';
import type { Step } from './specwriter.js';

const STEP_TIMEOUT = 7_000;

export function describeStep(step: Step): string {
  if (step.action === 'goto') return `goto ${step.url}`;
  if (step.action === 'expectUrl' || step.action === 'expectTitle') return `${step.action} "${step.value}"`;
  const target = toCode(step.locator);
  const extra = 'value' in step ? ` "${step.action === 'fill' && /pass/i.test(target) ? '••••' : step.value}"` : 'key' in step ? ` ${step.key}` : '';
  return `${step.action} ${target}${extra}`;
}

/**
 * Executes one step in a live page. Throws a short, readable error on failure.
 * env holds the values for {{env.NAME}} (see core/env.ts).
 */
export async function executeStep(page: Page, step: Step, baseUrl: string, env: NodeJS.ProcessEnv = process.env): Promise<void> {
  const t = { timeout: STEP_TIMEOUT };
  if (step.action === 'goto') {
    const target = new URL(step.url, baseUrl).toString();
    assertUrlAllowed(target);
    await page.goto(target);
    return;
  }
  if (step.action === 'expectUrl') {
    await expect(page).toHaveURL(new RegExp(step.value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')), t);
    return;
  }
  if (step.action === 'expectTitle') {
    await expect(page).toHaveTitle(new RegExp(step.value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')), t);
    return;
  }
  const loc = resolve(page, step.locator);
  switch (step.action) {
    case 'click':
      return loc.click(t);
    case 'fill':
      return loc.fill(resolveValue(step.value, env), t);
    case 'select':
      await loc.selectOption(resolveValue(step.value, env), t);
      return;
    case 'check':
      return loc.check(t);
    case 'uncheck':
      return loc.uncheck(t);
    case 'press':
      return loc.press(step.key, t);
    case 'expectVisible':
      return expect(loc).toBeVisible(t);
    case 'expectHidden':
      return expect(loc).toBeHidden(t);
    case 'expectText':
      return step.exact ? expect(loc).toHaveText(step.value, t) : expect(loc).toContainText(step.value, t);
    case 'expectValue':
      return expect(loc).toHaveValue(step.value, t);
    case 'expectChecked':
      return expect(loc).toBeChecked(t);
    case 'expectCount':
      return expect(loc).toHaveCount(step.count, t);
  }
}

/** Shortens Playwright's long error messages to what an AI (or human) needs. */
export function shortError(e: unknown): string {
  const raw = (e as Error)?.message ?? String(e);
  // eslint-disable-next-line no-control-regex
  const lines = raw.replace(/\u001b\[[0-9;]*m/g, '').split('\n').map((l) => l.trimEnd()).filter(Boolean);
  return redact(lines.slice(0, 8).join('\n'));
}
