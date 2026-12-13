import fs from 'node:fs';
import path from 'node:path';
import { UserFacingError } from './errors.js';

export interface ProjectInfo {
  dir: string;
  hasPackageJson: boolean;
  hasPlaywrightDependency: boolean;
  configFile?: string;
  language: 'ts' | 'js';
  testDir: string;
  baseURL?: string;
  pagesDir?: string;
  /** Module that exports a custom `test` (fixtures), relative to the project dir. */
  fixturesFile?: string;
  specCount: number;
}

const CONFIG_NAMES = ['playwright.config.ts', 'playwright.config.mts', 'playwright.config.js', 'playwright.config.mjs', 'playwright.config.cjs'];
const PAGES_DIRS = ['pages', 'page-objects', 'pageObjects', 'tests/pages', 'src/pages'];
const FIXTURE_FILES = ['fixtures/index.ts', 'fixtures/index.js', 'fixtures.ts', 'tests/fixtures.ts', 'tests/fixtures/index.ts', 'fixtures/test.ts'];

export function resolveProjectDir(projectDir: string): string {
  const dir = path.resolve(projectDir);
  if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) {
    throw new UserFacingError(`The project folder "${dir}" does not exist.`, 'Pass the full path of your test project folder.');
  }
  return dir;
}

/**
 * Reads a project and works out its conventions, so generated code can follow them.
 * With allowMissing, a folder that does not exist yet counts as an empty project (scaffold_framework's proposal).
 */
export function detectProject(projectDir: string, opts: { allowMissing?: boolean } = {}): ProjectInfo {
  const dir = opts.allowMissing && !fs.existsSync(path.resolve(projectDir)) ? path.resolve(projectDir) : resolveProjectDir(projectDir);
  const pkgPath = path.join(dir, 'package.json');
  const hasPackageJson = fs.existsSync(pkgPath);
  let hasPlaywrightDependency = false;
  if (hasPackageJson) {
    try {
      const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8')) as Record<string, Record<string, string> | undefined>;
      hasPlaywrightDependency = Boolean(pkg.dependencies?.['@playwright/test'] ?? pkg.devDependencies?.['@playwright/test']);
    } catch {
      /* unreadable package.json, treat as no dependency */
    }
  }
  const configFile = CONFIG_NAMES.find((n) => fs.existsSync(path.join(dir, n)));
  const configText = configFile ? fs.readFileSync(path.join(dir, configFile), 'utf8') : '';
  const testDir = matchString(configText, /testDir\s*:\s*['"`]([^'"`]+)['"`]/)?.replace(/^\.\//, '') ?? 'tests';
  // A literal baseURL, or the first URL of an ENVIRONMENTS map (as written by scaffold_framework)
  const baseURL =
    matchString(configText, /baseURL\s*:\s*['"`]([^'"`$]+)['"`]/) ??
    matchString(matchString(configText, /ENVIRONMENTS[^{]*\{([^}]*)\}/) ?? '', /['"`](https?:\/\/[^'"`]+)['"`]/);
  const language: 'ts' | 'js' = configFile ? (/\.m?ts$/.test(configFile) ? 'ts' : 'js') : 'ts';
  const pagesDir = PAGES_DIRS.find((d) => fs.existsSync(path.join(dir, d)) && fs.statSync(path.join(dir, d)).isDirectory());
  const fixturesFile = FIXTURE_FILES.find((f) => {
    const p = path.join(dir, f);
    return fs.existsSync(p) && /export\s+(const|let)\s+test\b|export\s*\{[^}]*\btest\b/.test(fs.readFileSync(p, 'utf8'));
  });
  return {
    dir,
    hasPackageJson,
    hasPlaywrightDependency,
    configFile,
    language,
    testDir,
    baseURL,
    pagesDir,
    fixturesFile,
    specCount: countSpecs(path.join(dir, testDir)),
  };
}

function matchString(text: string, re: RegExp): string | undefined {
  return re.exec(text)?.[1];
}

function countSpecs(dir: string, depth = 0): number {
  if (depth > 5 || !fs.existsSync(dir)) return 0;
  let n = 0;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name === 'node_modules' || e.name.startsWith('.')) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) n += countSpecs(p, depth + 1);
    else if (/\.(spec|test)\.[mc]?[jt]s$/.test(e.name)) n++;
  }
  return n;
}

/** Makes sure a path stays inside the project folder (no "../" escapes). */
export function safeJoin(root: string, rel: string): string {
  const full = path.resolve(root, rel);
  const relToRoot = path.relative(root, full);
  if (relToRoot.startsWith('..') || path.isAbsolute(relToRoot)) {
    throw new UserFacingError(`Refusing to write outside the project folder: "${rel}".`);
  }
  return full;
}

/** Forward-slash relative path, for messages and imports. */
export function rel(root: string, full: string): string {
  return path.relative(root, full).split(path.sep).join('/');
}
