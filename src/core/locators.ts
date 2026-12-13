import { z } from 'zod';
import type { Locator, Page } from '@playwright/test';

/**
 * A locator described as data. Only Playwright's recommended, user-facing
 * locators can be expressed. There is deliberately no CSS or XPath option.
 */
export const ROLES = [
  'alert', 'alertdialog', 'article', 'banner', 'button', 'cell', 'checkbox', 'columnheader', 'combobox',
  'complementary', 'contentinfo', 'dialog', 'form', 'grid', 'gridcell', 'group', 'heading', 'img', 'link',
  'list', 'listbox', 'listitem', 'main', 'menu', 'menubar', 'menuitem', 'menuitemcheckbox', 'menuitemradio',
  'navigation', 'option', 'paragraph', 'progressbar', 'radio', 'radiogroup', 'region', 'row', 'rowheader',
  'search', 'searchbox', 'slider', 'spinbutton', 'status', 'switch', 'tab', 'table', 'tablist', 'tabpanel',
  'textbox', 'toolbar', 'tooltip', 'tree', 'treeitem',
] as const;
export type Role = (typeof ROLES)[number];

export const locatorSchema = z.discriminatedUnion('by', [
  z.object({
    by: z.literal('role'),
    role: z.enum(ROLES),
    name: z.string().optional().describe('Accessible name, e.g. the button text'),
    exact: z.boolean().optional(),
  }),
  z.object({ by: z.literal('label'), value: z.string().min(1), exact: z.boolean().optional() }),
  z.object({ by: z.literal('placeholder'), value: z.string().min(1), exact: z.boolean().optional() }),
  z.object({ by: z.literal('text'), value: z.string().min(1), exact: z.boolean().optional() }),
  z.object({ by: z.literal('testid'), value: z.string().min(1) }),
]);
export type LocatorSpec = z.infer<typeof locatorSchema>;

/** Base preference: role+name > label > placeholder > test id > text. */
const BASE_SCORE: Record<LocatorSpec['by'], number> = { role: 100, label: 90, placeholder: 80, testid: 75, text: 60 };

export function quote(s: string): string {
  return `'${s.replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\r?\n/g, '\\n')}'`;
}

/** Renders a locator as TypeScript, e.g. page.getByRole('button', { name: 'Log in' }). */
export function toCode(spec: LocatorSpec, root = 'page'): string {
  switch (spec.by) {
    case 'role': {
      const opts: string[] = [];
      if (spec.name !== undefined) opts.push(`name: ${quote(spec.name)}`);
      if (spec.exact) opts.push('exact: true');
      return `${root}.getByRole(${quote(spec.role)}${opts.length ? `, { ${opts.join(', ')} }` : ''})`;
    }
    case 'label':
      return `${root}.getByLabel(${quote(spec.value)}${spec.exact ? ', { exact: true }' : ''})`;
    case 'placeholder':
      return `${root}.getByPlaceholder(${quote(spec.value)}${spec.exact ? ', { exact: true }' : ''})`;
    case 'text':
      return `${root}.getByText(${quote(spec.value)}${spec.exact ? ', { exact: true }' : ''})`;
    case 'testid':
      return `${root}.getByTestId(${quote(spec.value)})`;
  }
}

export function resolve(page: Page, spec: LocatorSpec): Locator {
  switch (spec.by) {
    case 'role':
      return page.getByRole(spec.role, {
        ...(spec.name !== undefined ? { name: spec.name } : {}),
        ...(spec.exact ? { exact: true } : {}),
      });
    case 'label':
      return page.getByLabel(spec.value, spec.exact ? { exact: true } : undefined);
    case 'placeholder':
      return page.getByPlaceholder(spec.value, spec.exact ? { exact: true } : undefined);
    case 'text':
      return page.getByText(spec.value, spec.exact ? { exact: true } : undefined);
    case 'testid':
      return page.getByTestId(spec.value);
  }
}

/** Raw facts about an element, collected in the browser. */
export interface ElementFacts {
  tag: string;
  role?: string;
  name?: string;
  label?: string;
  placeholder?: string;
  testId?: string;
  text?: string;
  type?: string;
}

/** Every locator we could use for an element, most preferred first (unverified). */
export function candidatesFor(el: ElementFacts): LocatorSpec[] {
  const out: LocatorSpec[] = [];
  const name = el.name?.trim();
  if (el.role && (ROLES as readonly string[]).includes(el.role) && name) {
    out.push({ by: 'role', role: el.role as Role, name, exact: true });
  }
  if (el.label?.trim()) out.push({ by: 'label', value: el.label.trim(), exact: true });
  if (el.placeholder?.trim()) out.push({ by: 'placeholder', value: el.placeholder.trim(), exact: true });
  if (el.testId?.trim()) out.push({ by: 'testid', value: el.testId.trim() });
  const text = el.text?.trim();
  if (text && text.length <= 60 && !['input', 'select', 'textarea'].includes(el.tag)) {
    out.push({ by: 'text', value: text, exact: true });
  }
  return out;
}

export interface RankedLocator {
  locator: LocatorSpec;
  code: string;
  score: number;
  matches: number;
  reason: string;
}

/** Score a candidate given how many elements it matches on the live page. */
export function scoreCandidate(spec: LocatorSpec, matches: number): RankedLocator {
  let score = BASE_SCORE[spec.by];
  let reason: string;
  if (matches === 1) {
    reason = `${describeKind(spec)}, unique on the page`;
  } else if (matches === 0) {
    score = 0;
    reason = `${describeKind(spec)}, matches nothing (not usable)`;
  } else {
    score -= 50;
    reason = `${describeKind(spec)}, but matches ${matches} elements (not unique)`;
  }
  return { locator: spec, code: toCode(spec), score, matches, reason };
}

function describeKind(spec: LocatorSpec): string {
  switch (spec.by) {
    case 'role':
      return 'Role + accessible name (most resilient, matches what users see)';
    case 'label':
      return 'Form label';
    case 'placeholder':
      return 'Placeholder text';
    case 'testid':
      return 'Test ID (stable, but invisible to users)';
    case 'text':
      return 'Visible text';
  }
}

/** Verifies candidates on the live page and returns them best first. */
export async function rankOnPage(page: Page, candidates: LocatorSpec[]): Promise<RankedLocator[]> {
  const ranked: RankedLocator[] = [];
  for (const c of candidates) {
    const matches = await resolve(page, c)
      .count()
      .catch(() => 0);
    ranked.push(scoreCandidate(c, matches));
  }
  return ranked.filter((r) => r.matches > 0).sort((a, b) => b.score - a.score);
}
