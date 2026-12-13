/**
 * {{env.NAME}} values for the browser tools. They come from the same places the tests read them: the
 * environment, then the project's .env file. The AI only ever sends and receives the name: the value is
 * read here, typed into the page and, when it is a secret, masked in everything the tool returns.
 */
import fs from 'node:fs';
import path from 'node:path';
import util from 'node:util';
import { UserFacingError } from './errors.js';
import { resolveProjectDir } from './project.js';

const PLACEHOLDER = /^\{\{\s*env\.([A-Z_][A-Z0-9_]*)\s*\}\}$/;
const SECRET_NAME = /PASS|PWD|SECRET|TOKEN|KEY|CREDENTIAL|COOKIE|PIN\b|OTP/i;

/** The variable name when the value is exactly {{env.NAME}}. */
export function envName(value: string): string | undefined {
  return PLACEHOLDER.exec(value)?.[1];
}

/**
 * The variables a run can use: the project's .env (when projectDir is given), overridden by variables
 * that are already set, the same precedence as process.loadEnvFile in playwright.config. Nothing is
 * added to process.env, so one project's values never reach the next call.
 */
export function projectEnv(projectDir?: string, base: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  if (!projectDir) return base;
  const file = path.join(resolveProjectDir(projectDir), '.env');
  if (!fs.existsSync(file)) return base;
  if (typeof util.parseEnv !== 'function') {
    throw new UserFacingError('Reading the project\'s .env file needs Node.js 20.12 or newer.', 'Install the current Node.js LTS, then restart your AI tool.');
  }
  return { ...util.parseEnv(fs.readFileSync(file, 'utf8')), ...base };
}

/** The real value of {{env.NAME}} (any other value is returned as it is). Refuses to type nothing. */
export function resolveValue(value: string, env: NodeJS.ProcessEnv = process.env): string {
  const name = envName(value);
  if (!name) return value;
  const found = env[name];
  if (!found) {
    throw new UserFacingError(
      `{{env.${name}}} has no value, so the flow was not run.`,
      `Add a line ${name}=… to the .env file in the test project (never commit that file, and don't paste the value into the chat), ` +
        'and pass that folder as projectDir.',
    );
  }
  return found;
}

/**
 * Checks every placeholder before a browser opens, and returns the secret values among them: those of
 * secret-looking names, and anything typed into a password-like field.
 */
export function secretValues(inputs: Array<{ value: string; field: string }>, env: NodeJS.ProcessEnv): string[] {
  const secrets = new Set<string>();
  for (const { value, field } of inputs) {
    const name = envName(value);
    if (!name) continue;
    const real = resolveValue(value, env);
    if (SECRET_NAME.test(name) || /pass|secret|token/i.test(field)) secrets.add(real);
  }
  return [...secrets];
}

/** Replaces the secret values in every string of a result (snapshots, errors, URLs). */
export function maskValues<T>(data: T, secrets: string[]): T {
  if (!secrets.length) return data;
  // Longest first, so a secret that contains another one is hidden completely.
  const forms = [...new Set(secrets.flatMap((s) => [s, encodeURIComponent(s), JSON.stringify(s).slice(1, -1)]))].sort((a, b) => b.length - a.length);
  const walk = (v: unknown): unknown => {
    if (typeof v === 'string') return forms.reduce((text, s) => text.split(s).join('•••'), v);
    if (Array.isArray(v)) return v.map(walk);
    if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x)]));
    return v;
  };
  return walk(data) as T;
}
