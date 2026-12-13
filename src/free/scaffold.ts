import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { detectInstalledChannel } from '../core/browser.js';
import { unifiedDiff } from '../core/diff.js';
import { quote } from '../core/locators.js';
import { detectProject, rel, safeJoin } from '../core/project.js';
import type { PlannedFile } from '../core/specwriter.js';

export interface AuthSetupInput {
  loginPath: string;
  usernameLabel: string;
  passwordLabel: string;
  submitButtonName: string;
  successUrlContains: string;
}

export interface ScaffoldInput {
  projectDir: string;
  baseUrl: string;
  environments?: Record<string, string>;
  usePageObjects?: boolean;
  authSetup?: AuthSetupInput;
}

export interface ScaffoldPlan {
  files: PlannedFile[];
  skipped: { path: string; reason: string }[];
  suggestions: string[];
  nextSteps: string[];
}

const require = createRequire(import.meta.url);
const PW_VERSION: string = (require('@playwright/test/package.json') as { version: string }).version;

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');

/** Plans a complete Playwright framework. Only adds what is missing and never changes existing files. */
export function planScaffold(input: ScaffoldInput): ScaffoldPlan {
  const project = detectProject(input.projectDir, { allowMissing: true });
  const dir = project.dir;
  const usePom = input.usePageObjects ?? true;
  const envs = { dev: input.baseUrl.replace(/\/$/, ''), ...(input.environments ?? {}) };
  const channel = detectInstalledChannel();
  const files: PlannedFile[] = [];
  const skipped: ScaffoldPlan['skipped'] = [];
  const suggestions: string[] = [];

  const add = (relPath: string, content: string) => {
    const full = safeJoin(dir, relPath);
    if (fs.existsSync(full)) {
      skipped.push({ path: relPath, reason: 'already exists, left untouched' });
      return false;
    }
    files.push({ path: rel(dir, full), existed: false, content, diff: unifiedDiff('', content, relPath), willWrite: true });
    return true;
  };

  // package.json
  if (!project.hasPackageJson) {
    add('package.json', `${JSON.stringify(packageJson(path.basename(dir)), null, 2)}\n`);
  } else {
    skipped.push({ path: 'package.json', reason: 'already exists, left untouched' });
    if (!project.hasPlaywrightDependency) suggestions.push(`Add Playwright: npm install -D @playwright/test@${PW_VERSION}`);
    suggestions.push('Optional npm scripts: "test": "playwright test", "test:headed": "playwright test --headed", "report": "playwright show-report"');
  }

  // playwright.config.ts
  if (project.configFile) {
    skipped.push({ path: project.configFile, reason: 'existing Playwright config, left untouched' });
    if (input.authSetup) suggestions.push('Your config already exists, so the login setup project was not wired in. Add a "setup" project that runs tests/auth.setup.ts, then set storageState: ".auth/user.json" on your browser projects.');
  } else {
    add('playwright.config.ts', configTemplate(envs, channel, Boolean(input.authSetup)));
  }
  const testDir = project.configFile ? project.testDir : 'tests';

  add('.env.example', envExample(Object.keys(envs), Boolean(input.authSetup)));

  const ignore = ['node_modules/', 'test-results/', 'playwright-report/', 'blob-report/', 'ficusroot-report/', '.auth/', '.env', '.ficusroot/'];
  if (!add('.gitignore', `${ignore.join('\n')}\n`)) {
    const existing = fs.readFileSync(path.join(dir, '.gitignore'), 'utf8');
    const missing = ignore.filter((l) => !existing.split(/\r?\n/).includes(l));
    if (missing.length) suggestions.push(`Add to .gitignore: ${missing.join(' ')}`);
  }

  // Page Objects + fixtures
  const pagesDir = project.pagesDir ?? 'pages';
  let fixturesAdded = false;
  if (usePom) {
    add(`${pagesDir}/BasePage.ts`, basePage());
    add(`${pagesDir}/HomePage.ts`, homePage());
    if (!project.fixturesFile) fixturesAdded = add('fixtures/index.ts', fixtures(pagesDir));
  }

  // First tests
  if (project.specCount === 0) {
    add(`${testDir}/smoke.spec.ts`, smokeSpec(usePom && (fixturesAdded || Boolean(project.fixturesFile)), testDir));
  } else {
    skipped.push({ path: `${testDir}/`, reason: `${project.specCount} existing test file(s), no sample test added` });
  }
  if (input.authSetup) add(`${testDir}/auth.setup.ts`, authSetup(input.authSetup));

  add('README-TESTS.md', readme(Object.keys(envs), Boolean(input.authSetup)));

  const nextSteps = [
    project.hasPlaywrightDependency || !project.hasPackageJson ? 'npm install' : `npm install -D @playwright/test@${PW_VERSION}`,
    channel
      ? `Tests will use the ${channel === 'msedge' ? 'Microsoft Edge' : 'Google Chrome'} already installed on this machine (no browser download needed).`
      : 'No Edge or Chrome found: run "npx playwright install chromium" once.',
    input.authSetup ? 'Copy .env.example to .env and fill in TEST_USERNAME and TEST_PASSWORD.' : '',
    'npx playwright test',
  ].filter(Boolean);
  return { files, skipped, suggestions, nextSteps };
}

function packageJson(name: string) {
  return {
    name: name.toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '') || 'playwright-tests',
    version: '1.0.0',
    private: true,
    scripts: {
      test: 'playwright test',
      'test:headed': 'playwright test --headed',
      'test:ui': 'playwright test --ui',
      report: 'playwright show-report',
    },
    devDependencies: { '@playwright/test': PW_VERSION, '@types/node': '^20.11.0' },
  };
}

function configTemplate(envs: Record<string, string>, channel: string | undefined, auth: boolean): string {
  const envLines = Object.entries(envs).map(([k, v]) => `  ${/^[a-z_][a-z0-9_]*$/i.test(k) ? k : quote(k)}: ${quote(v)},`);
  return `import { defineConfig, devices } from '@playwright/test';
import fs from 'node:fs';

// Local settings come from .env (never commit it, copy .env.example instead).
if (fs.existsSync('.env') && typeof process.loadEnvFile === 'function') process.loadEnvFile('.env');

/** Where each environment lives. Choose one with TEST_ENV (default: dev), or override with BASE_URL. */
const ENVIRONMENTS: Record<string, string> = {
${envLines.join('\n')}
};
const env = process.env.TEST_ENV ?? 'dev';
const baseURL = process.env.BASE_URL ?? ENVIRONMENTS[env];
if (!baseURL) throw new Error(\`Unknown TEST_ENV "\${env}". Use one of: \${Object.keys(ENVIRONMENTS).join(', ')}\`);

// Locally we use the browser already installed on this machine (no big download).
// In CI, Playwright's own Chromium is used: run "npx playwright install --with-deps chromium" there.
const channel = process.env.CI ? undefined : ${channel ? quote(channel) : 'undefined'};

export default defineConfig({
  testDir: './tests',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 2 : undefined,
  reporter: [['list'], ['html', { open: 'never' }], ['json', { outputFile: 'test-results/results.json' }]],
  use: {
    baseURL,
    // Traces include a screenshot of every step, which is enough to debug failures.
    // (Video is off because it needs an extra download, ffmpeg. Turn it on with: video: 'retain-on-failure')
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
${
  auth
    ? `    { name: 'setup', testMatch: /auth\\.setup\\.ts/, use: { channel } },
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'], channel, storageState: '.auth/user.json' },
      dependencies: ['setup'],
    },`
    : `    { name: 'chromium', use: { ...devices['Desktop Chrome'], channel } },`
}
  ],
});
`;
}

function envExample(envNames: string[], auth: boolean): string {
  return [
    '# Copy this file to .env for local settings. Never commit .env.',
    `# Which environment to test: ${envNames.join(' | ')}`,
    'TEST_ENV=dev',
    '# Optional: override the URL completely',
    '# BASE_URL=http://localhost:3000',
    ...(auth ? ['', '# Test account used by tests/auth.setup.ts (use a dedicated test user, not a real person)', 'TEST_USERNAME=', 'TEST_PASSWORD='] : []),
    '',
  ].join('\n');
}

function basePage(): string {
  return `import type { Page } from '@playwright/test';

/** Shared helpers for every page object. Keep locators in the page classes, not here. */
export abstract class BasePage {
  constructor(readonly page: Page) {}

  /** Path of this page relative to baseURL, e.g. '/login'. */
  abstract readonly path: string;

  async open(): Promise<void> {
    await this.page.goto(this.path);
  }
}
`;
}

function homePage(): string {
  return `import type { Locator, Page } from '@playwright/test';
import { BasePage } from './BasePage';

export class HomePage extends BasePage {
  readonly path = '/';
  readonly mainHeading: Locator;

  constructor(page: Page) {
    super(page);
    this.mainHeading = page.getByRole('heading', { level: 1 });
  }
}
`;
}

function fixtures(pagesDir: string): string {
  const imp = `../${pagesDir.replace(/\\/g, '/')}/HomePage`;
  return `import { test as base, expect } from '@playwright/test';
import { HomePage } from '${imp}';

/**
 * Page objects as fixtures: tests ask for what they need, e.g. async ({ homePage }) => { … }.
 * Add a line here for every new page object.
 */
type Pages = {
  homePage: HomePage;
};

export const test = base.extend<Pages>({
  homePage: async ({ page }, use) => {
    await use(new HomePage(page));
  },
});

export { expect };
`;
}

function smokeSpec(withFixtures: boolean, testDir: string): string {
  if (withFixtures) {
    const depth = testDir.split('/').filter(Boolean).length;
    const imp = `${'../'.repeat(depth)}fixtures`;
    return `import { test, expect } from '${imp}';

test('home page loads', async ({ homePage, page }) => {
  await homePage.open();
  await expect(page).toHaveTitle(/.+/);
});
`;
  }
  return `import { test, expect } from '@playwright/test';

test('home page loads', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveTitle(/.+/);
});
`;
}

function authSetup(a: AuthSetupInput): string {
  return `import { test as setup, expect } from '@playwright/test';
import fs from 'node:fs';

const authFile = '.auth/user.json';

/** Logs in once and saves the session, so every test starts already logged in. */
setup('log in', async ({ page }) => {
  const username = process.env.TEST_USERNAME;
  const password = process.env.TEST_PASSWORD;
  if (!username || !password) {
    throw new Error('Set TEST_USERNAME and TEST_PASSWORD in .env (copy .env.example) before running the tests.');
  }
  await page.goto(${quote(a.loginPath)});
  await page.getByLabel(${quote(a.usernameLabel)}).fill(username);
  await page.getByLabel(${quote(a.passwordLabel)}, { exact: true }).fill(password);
  await page.getByRole('button', { name: ${quote(a.submitButtonName)} }).click();
  await expect(page).toHaveURL(/${esc(a.successUrlContains)}/);
  fs.mkdirSync('.auth', { recursive: true });
  await page.context().storageState({ path: authFile });
});
`;
}

function readme(envNames: string[], auth: boolean): string {
  return `# Playwright tests

Set up with FicusRoot Test Toolkit for Playwright.

## Run
\`\`\`powershell
npm install
npx playwright test            # all tests (environment: dev)
npx playwright test --headed   # watch the browser
npx playwright show-report     # open the last HTML report
\`\`\`

Choose an environment: \`$env:TEST_ENV="${envNames[1] ?? 'staging'}"; npx playwright test\` (PowerShell) or \`TEST_ENV=${envNames[1] ?? 'staging'} npx playwright test\` (macOS/Linux).
Available: ${envNames.join(', ')}. They are defined at the top of \`playwright.config.ts\`.
${auth ? '\nLogin: copy `.env.example` to `.env` and fill in the test account. `tests/auth.setup.ts` logs in once and every test reuses the session.\n' : ''}
## Structure
- \`pages/\`: page objects (one class per page, locators live here)
- \`fixtures/\`: gives tests their page objects, e.g. \`async ({ homePage }) => …\`
- \`tests/\`: the tests

## Rules
Use \`getByRole\`, \`getByLabel\`, \`getByPlaceholder\`, \`getByText\` or \`getByTestId\`. Never use long CSS chains, XPath or fixed waits.
`;
}
