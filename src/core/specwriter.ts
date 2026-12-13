import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { locatorSchema, quote, toCode, type LocatorSpec } from './locators.js';
import { rel, safeJoin, type ProjectInfo } from './project.js';
import { unifiedDiff } from './diff.js';
import { UserFacingError } from './errors.js';

const common = {
  locator: locatorSchema,
  pageObject: z
    .string()
    .regex(/^[A-Z][A-Za-z0-9]*Page$/, 'Page Object names look like "LoginPage"')
    .optional()
    .describe('Page Object this element belongs to, e.g. "LoginPage" (used when Page Objects are on)'),
  element: z
    .string()
    .regex(/^[a-z][A-Za-z0-9]*$/, 'Element names are camelCase, e.g. "usernameInput"')
    .optional()
    .describe('camelCase property name for this element in the Page Object, e.g. "loginButton"'),
};
const valueField = z
  .string()
  .describe('Literal value. For secrets use {{env.NAME}}, which becomes process.env.NAME in the test (never hard-code real passwords).');

export const stepSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('goto'), url: z.string().min(1) }),
  z.object({ action: z.literal('click'), ...common }),
  z.object({ action: z.literal('fill'), ...common, value: valueField }),
  z.object({ action: z.literal('select'), ...common, value: valueField }),
  z.object({ action: z.literal('check'), ...common }),
  z.object({ action: z.literal('uncheck'), ...common }),
  z.object({ action: z.literal('press'), ...common, key: z.string().min(1).describe('e.g. "Enter"') }),
  z.object({ action: z.literal('expectVisible'), ...common }),
  z.object({ action: z.literal('expectHidden'), ...common }),
  z.object({
    action: z.literal('expectText'),
    ...common,
    value: z.string(),
    exact: z
      .boolean()
      .optional()
      .describe('true: the whole text must match. Use it for counts, totals and other short values, so "1" does not also pass for "10". Default: contains.'),
  }),
  z.object({ action: z.literal('expectValue'), ...common, value: z.string() }),
  z.object({ action: z.literal('expectChecked'), ...common }),
  z.object({ action: z.literal('expectCount'), ...common, count: z.number().int().min(0) }),
  z.object({ action: z.literal('expectUrl'), value: z.string().min(1).describe('Part of the URL, e.g. "/inventory"') }),
  z.object({ action: z.literal('expectTitle'), value: z.string().min(1) }),
]);
export type Step = z.infer<typeof stepSchema>;
type ElementStep = Extract<Step, { locator: LocatorSpec }>;

export interface WriteSpecInput {
  project: ProjectInfo;
  testName: string;
  fileName?: string;
  describe?: string;
  steps: Step[];
  usePageObjects?: boolean;
}

export interface PlannedFile {
  path: string;
  existed: boolean;
  content: string;
  diff: string;
  /** False when an existing file is reused as-is (e.g. an existing Page Object). */
  willWrite: boolean;
}

export interface SpecPlan {
  files: PlannedFile[];
  specPath: string;
  notes: string[];
}

export function slugify(s: string): string {
  return (
    s
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60) || 'test'
  );
}

function camel(s: string): string {
  const words = s.replace(/[^A-Za-z0-9]+/g, ' ').trim().split(/\s+/).filter(Boolean).slice(0, 5);
  if (!words.length) return 'element';
  const out = words.map((w, i) => (i === 0 ? w.toLowerCase() : w[0]!.toUpperCase() + w.slice(1).toLowerCase())).join('');
  return /^[0-9]/.test(out) ? `el${out}` : out;
}

function defaultElementName(spec: LocatorSpec): string {
  const base = spec.by === 'role' ? `${spec.name ?? ''} ${spec.role}` : spec.value;
  return camel(base);
}

/** Renders a value: {{env.NAME}} → process.env.NAME ?? '' ; otherwise a quoted literal. */
export function renderValue(v: string): string {
  const m = /^\{\{\s*env\.([A-Z_][A-Z0-9_]*)\s*\}\}$/.exec(v);
  return m ? `process.env.${m[1]} ?? ''` : quote(v);
}

function regexFor(substr: string): string {
  return `/${substr.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}/`;
}

/** Turns an absolute URL into a path when it matches the project's baseURL. */
function gotoTarget(url: string, baseURL?: string): string {
  if (!baseURL) return url;
  try {
    const u = new URL(url);
    const b = new URL(baseURL);
    if (u.origin === b.origin && (b.pathname === '/' || b.pathname === '')) return `${u.pathname}${u.search}${u.hash}` || '/';
  } catch {
    /* relative already */
  }
  return url;
}

function actionCode(step: Step, target: string, baseURL?: string): string {
  switch (step.action) {
    case 'goto':
      return `await page.goto(${quote(gotoTarget(step.url, baseURL))});`;
    case 'click':
      return `await ${target}.click();`;
    case 'fill':
      return `await ${target}.fill(${renderValue(step.value)});`;
    case 'select':
      return `await ${target}.selectOption(${renderValue(step.value)});`;
    case 'check':
      return `await ${target}.check();`;
    case 'uncheck':
      return `await ${target}.uncheck();`;
    case 'press':
      return `await ${target}.press(${quote(step.key)});`;
    case 'expectVisible':
      return `await expect(${target}).toBeVisible();`;
    case 'expectHidden':
      return `await expect(${target}).toBeHidden();`;
    case 'expectText':
      return step.exact ? `await expect(${target}).toHaveText(${quote(step.value)});` : `await expect(${target}).toContainText(${quote(step.value)});`;
    case 'expectValue':
      return `await expect(${target}).toHaveValue(${quote(step.value)});`;
    case 'expectChecked':
      return `await expect(${target}).toBeChecked();`;
    case 'expectCount':
      return `await expect(${target}).toHaveCount(${step.count});`;
    case 'expectUrl':
      return `await expect(page).toHaveURL(${regexFor(step.value)});`;
    case 'expectTitle':
      return `await expect(page).toHaveTitle(${regexFor(step.value)});`;
  }
}

function hasLocator(s: Step): s is ElementStep {
  return 'locator' in s;
}

interface ExistingPom {
  path: string;
  props: Set<string>;
  /** Locator code → property name, from the constructor's `this.x = page.getBy…(…)` lines (see sameLocator). */
  byLocator: Map<string, string>;
}

/** Locator code compared ignoring spacing, quote style and trailing commas. */
function normCode(code: string): string {
  return code.replace(/\s+/g, '').replace(/"/g, "'").replace(/,([})])/g, '$1');
}

/** The same locator without `exact: true`: the project's Page Object may match a little more loosely. */
function looseCode(code: string): string {
  return normCode(code).replace(/,\{exact:true\}|,exact:true|exact:true,?/g, '').replace(/,\{\}\)/g, ')');
}

function readExistingPom(file: string): ExistingPom | undefined {
  if (!fs.existsSync(file)) return undefined;
  const text = fs.readFileSync(file, 'utf8');
  const props = new Set<string>();
  for (const m of text.matchAll(/readonly\s+([A-Za-z0-9_]+)\s*:\s*Locator/g)) props.add(m[1]!);
  const byLocator = new Map<string, string>();
  for (const m of text.matchAll(/this\.([A-Za-z0-9_]+)\s*=\s*([^;]+);/g)) {
    if (props.has(m[1]!) && !byLocator.has(normCode(m[2]!))) byLocator.set(normCode(m[2]!), m[1]!);
  }
  return { path: file, props, byLocator };
}

/** The existing property that already holds this locator (under another name), if any. */
function sameLocator(pom: ExistingPom, code: string): string | undefined {
  const exact = pom.byLocator.get(normCode(code));
  if (exact) return exact;
  for (const [existing, prop] of pom.byLocator) if (looseCode(existing) === looseCode(code)) return prop;
  return undefined;
}

function importPath(fromFile: string, toFile: string): string {
  let p = path.relative(path.dirname(fromFile), toFile).split(path.sep).join('/');
  p = p.replace(/\.(ts|js|mts|mjs)$/, '').replace(/\/index$/, '');
  return p.startsWith('.') ? p : `./${p}`;
}

/** Plans the spec (and Page Object) files. Writes nothing. */
export function planSpec(input: WriteSpecInput): SpecPlan {
  const { project } = input;
  if (!input.steps.length) throw new UserFacingError('No steps were given, so there is nothing to write.');
  if (!input.steps.some((s) => s.action.startsWith('expect'))) {
    throw new UserFacingError(
      'This test has no assertions, so it would pass even if the app is broken.',
      'Add at least one expect step (e.g. expectVisible on the final confirmation message).',
    );
  }
  const notes: string[] = [];
  const ts = project.language === 'ts';
  const usePom = (input.usePageObjects ?? Boolean(project.pagesDir)) && ts;
  if ((input.usePageObjects ?? false) && !ts) notes.push('Page Objects are generated for TypeScript projects only. Locators were written inline.');

  const specRel = path.posix.join(project.testDir, `${slugify(input.fileName ?? input.testName)}.spec.${ts ? 'ts' : 'js'}`);
  const specFull = safeJoin(project.dir, specRel);
  const pagesDir = safeJoin(project.dir, project.pagesDir ?? 'pages');

  // Collect Page Object properties
  type PomPlan = { name: string; file: string; existing?: ExistingPom; props: Map<string, LocatorSpec> };
  const poms = new Map<string, PomPlan>();
  const targetFor = new Map<Step, string>();
  const todoFor = new Map<Step, string>();
  const noted = new Set<string>();
  const referenced = new Set<string>();
  for (const step of input.steps) {
    if (!hasLocator(step)) continue;
    const inline = toCode(step.locator);
    if (!usePom || !step.pageObject) {
      targetFor.set(step, inline);
      continue;
    }
    let pom = poms.get(step.pageObject);
    if (!pom) {
      const file = path.join(pagesDir, `${step.pageObject}.ts`);
      pom = { name: step.pageObject, file, existing: readExistingPom(file), props: new Map() };
      poms.set(step.pageObject, pom);
    }
    let prop = step.element ?? defaultElementName(step.locator);
    const varName = step.pageObject[0]!.toLowerCase() + step.pageObject.slice(1);
    if (pom.existing && !pom.existing.props.has(prop)) {
      const already = sameLocator(pom.existing, inline);
      if (already) {
        // The Page Object already has this element under another name: reuse it.
        if (!noted.has(`${step.pageObject}.${prop}`)) notes.push(`${step.pageObject} already has this element as "${already}", so the test uses ${varName}.${already} (not "${prop}").`);
        noted.add(`${step.pageObject}.${prop}`);
        prop = already;
      } else {
        // Never silently rewrite an existing Page Object: use the locator inline and tell the user (once per element).
        targetFor.set(step, inline);
        if (!noted.has(`${step.pageObject}.${prop}`)) {
          todoFor.set(step, `add "${prop}" to ${step.pageObject}`);
          notes.push(`${step.pageObject} already exists and has no "${prop}". The locator was written inline with a TODO so your file stays untouched.`);
        }
        noted.add(`${step.pageObject}.${prop}`);
        continue;
      }
    }
    if (!pom.existing) {
      const prev = pom.props.get(prop);
      if (prev && toCode(prev) !== inline) throw new UserFacingError(`Two different locators were given the same name "${prop}" in ${step.pageObject}.`);
      pom.props.set(prop, step.locator);
    }
    targetFor.set(step, `${varName}.${prop}`);
    referenced.add(pom.name);
  }

  // Spec file: only the Page Objects the test really uses (no unused imports or variables)
  const usedPoms = [...poms.values()].filter((p) => referenced.has(p.name));
  const testImport = project.fixturesFile ? importPath(specFull, path.join(project.dir, project.fixturesFile)) : '@playwright/test';
  const lines: string[] = [];
  lines.push(`import { test, expect } from ${quote(testImport)};`);
  for (const p of usedPoms) lines.push(`import { ${p.name} } from ${quote(importPath(specFull, p.file))};`);
  lines.push('');
  const indent = input.describe ? '    ' : '  ';
  if (input.describe) lines.push(`test.describe(${quote(input.describe)}, () => {`);
  lines.push(`${input.describe ? '  ' : ''}test(${quote(input.testName)}, async ({ page }) => {`);
  for (const p of usedPoms) lines.push(`${indent}const ${p.name[0]!.toLowerCase()}${p.name.slice(1)} = new ${p.name}(page);`);
  if (usedPoms.length) lines.push('');
  for (const step of input.steps) {
    const todo = todoFor.get(step);
    if (todo) lines.push(`${indent}// TODO: ${todo}`);
    lines.push(`${indent}${actionCode(step, targetFor.get(step) ?? 'page', project.baseURL)}`);
  }
  lines.push(`${input.describe ? '  ' : ''}});`);
  if (input.describe) lines.push('});');
  const specContent = `${lines.join('\n')}\n`;

  const files: PlannedFile[] = [];
  const specExisted = fs.existsSync(specFull);
  const oldSpec = specExisted ? fs.readFileSync(specFull, 'utf8') : '';
  files.push({ path: rel(project.dir, specFull), existed: specExisted, content: specContent, diff: unifiedDiff(oldSpec, specContent, rel(project.dir, specFull)), willWrite: oldSpec !== specContent });
  if (specExisted && oldSpec !== specContent) notes.push(`${rel(project.dir, specFull)} already exists and will be replaced. Check the diff, or pass a different fileName.`);

  for (const p of usedPoms) {
    if (p.existing) {
      files.push({ path: rel(project.dir, p.file), existed: true, content: fs.readFileSync(p.file, 'utf8'), diff: '', willWrite: false });
      continue;
    }
    const content = renderPom(p.name, p.props);
    files.push({ path: rel(project.dir, p.file), existed: false, content, diff: unifiedDiff('', content, rel(project.dir, p.file)), willWrite: true });
  }
  return { files, specPath: rel(project.dir, specFull), notes };
}

export function renderPom(name: string, props: Map<string, LocatorSpec>): string {
  const decl = [...props.keys()].map((k) => `  readonly ${k}: Locator;`);
  const assign = [...props.entries()].map(([k, spec]) => `    this.${k} = ${toCode(spec)};`);
  return [
    `import type { Locator, Page } from '@playwright/test';`,
    '',
    `export class ${name} {`,
    '  readonly page: Page;',
    ...decl,
    '',
    '  constructor(page: Page) {',
    '    this.page = page;',
    ...assign,
    '  }',
    '}',
    '',
  ].join('\n');
}

export function applyPlan(projectDir: string, files: PlannedFile[]): string[] {
  const written: string[] = [];
  for (const f of files) {
    if (!f.willWrite) continue;
    const full = safeJoin(projectDir, f.path);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, f.content);
    written.push(f.path);
  }
  return written;
}
