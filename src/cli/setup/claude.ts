/**
 * Claude Code: FicusRoot is installed as a Claude Code plugin from a local marketplace folder
 * (skills + MCP server in one step; `claude plugin …` commands), with a fallback to the classic
 * `claude mcp add` + copying the skills when the plugin commands aren't available.
 * Without the `claude` command at all (e.g. only the VS Code extension), the server goes into
 * ~/.claude.json directly (with a backup) and the skills into ~/.claude/skills.
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { whichPath } from '../../core/which.js';
import { addToConfig, homeDir, removeFromConfig, serverEntry, type ClientChange, type ClientInfo } from './clients.js';

export const PLUGIN = 'ficusroot';
export const MARKETPLACE = 'ficusroot';

export function claudeCli(env: NodeJS.ProcessEnv = process.env): string | undefined {
  return whichPath('claude', env);
}

/** Runs the claude command. npm installs claude.cmd on Windows, which needs the shell, so arguments are quoted for it. */
export function runClaude(cli: string, args: string[], env: NodeJS.ProcessEnv = process.env): { ok: boolean; out: string } {
  const viaShell = /\.(cmd|bat)$/i.test(cli);
  const r = viaShell
    ? spawnSync(`"${cli}" ${args.map((a) => `"${a.replace(/"/g, '\\"')}"`).join(' ')}`, { shell: true, encoding: 'utf8', env, timeout: 180_000, windowsHide: true })
    : spawnSync(cli, args, { encoding: 'utf8', env, timeout: 180_000, windowsHide: true });
  return { ok: r.status === 0, out: `${r.stdout ?? ''}${r.stderr ?? ''}`.trim() };
}

function claudeSkillsDir(env: NodeJS.ProcessEnv): string {
  return path.join(env.CLAUDE_CONFIG_DIR || path.join(homeDir(env), '.claude'), 'skills');
}

/** FicusRoot's skill folders for this edition (each has a SKILL.md). */
export function editionSkills(toolkit: string): string[] {
  const out: string[] = [];
  for (const edition of ['free', 'pro']) {
    const dir = path.join(toolkit, 'skills', edition);
    if (!fs.existsSync(dir)) continue;
    for (const name of fs.readdirSync(dir)) if (fs.existsSync(path.join(dir, name, 'SKILL.md'))) out.push(path.join(dir, name));
  }
  return out;
}

/** Writes the local plugin marketplace: .claude-plugin/marketplace.json + plugins/ficusroot (manifest, MCP server, skills). */
export function writeMarketplace(dir: string, o: { node: string; indexJs: string; toolkit: string; version: string; edition: string }): void {
  fs.rmSync(dir, { recursive: true, force: true });
  const plugin = path.join(dir, 'plugins', PLUGIN);
  fs.mkdirSync(path.join(dir, '.claude-plugin'), { recursive: true });
  fs.mkdirSync(path.join(plugin, '.claude-plugin'), { recursive: true });
  const description = 'FicusRoot Test Toolkit for Playwright: set up, write, heal, explain and report on Playwright tests, and never hide a real bug.';
  fs.writeFileSync(
    path.join(dir, '.claude-plugin', 'marketplace.json'),
    `${JSON.stringify({ name: MARKETPLACE, owner: { name: 'FicusRoot', url: 'https://ficusroot.us' }, description: 'FicusRoot, installed on this PC', plugins: [{ name: PLUGIN, source: `./plugins/${PLUGIN}`, description, version: o.version }] }, null, 2)}\n`,
  );
  fs.writeFileSync(
    path.join(plugin, '.claude-plugin', 'plugin.json'),
    `${JSON.stringify(
      {
        name: PLUGIN,
        displayName: 'FicusRoot Test Toolkit for Playwright',
        version: o.version,
        description,
        author: { name: 'FicusRoot', url: 'https://ficusroot.us' },
        homepage: 'https://ficusroot.us',
        license: o.edition === 'pro' ? 'Commercial' : 'MIT',
        keywords: ['playwright', 'testing', 'qa', 'test-automation'],
        // The server stays in the installed toolkit (with its dependencies); the plugin only points to it.
        mcpServers: { ficusroot: { command: o.node, args: [o.indexJs] } },
      },
      null,
      2,
    )}\n`,
  );
  for (const skill of editionSkills(o.toolkit)) fs.cpSync(skill, path.join(plugin, 'skills', path.basename(skill)), { recursive: true });
}

function copySkills(toolkit: string, env: NodeJS.ProcessEnv): string[] {
  const target = claudeSkillsDir(env);
  fs.mkdirSync(target, { recursive: true });
  const names: string[] = [];
  for (const skill of editionSkills(toolkit)) {
    const dest = path.join(target, path.basename(skill));
    fs.rmSync(dest, { recursive: true, force: true });
    fs.cpSync(skill, dest, { recursive: true });
    names.push(path.basename(skill));
  }
  return names;
}

function removeSkills(names: string[] | undefined, env: NodeJS.ProcessEnv): void {
  for (const n of names ?? []) fs.rmSync(path.join(claudeSkillsDir(env), n), { recursive: true, force: true });
}

/** A FicusRoot set up by hand earlier (user-level "ficusroot" server, copied skills): it would show up twice next to the plugin. */
function removeEarlierManualSetup(cli: string, toolkit: string, env: NodeJS.ProcessEnv, log: (s: string) => void): void {
  const user = path.join(homeDir(env), '.claude.json');
  try {
    const servers = (JSON.parse(fs.readFileSync(user, 'utf8')) as { mcpServers?: Record<string, unknown> }).mcpServers;
    if (servers?.ficusroot && runClaude(cli, ['mcp', 'remove', 'ficusroot', '--scope', 'user'], env).ok) log('replaced an earlier FicusRoot server entry (set up by hand)');
  } catch {
    /* no user config yet */
  }
  const names = editionSkills(toolkit).map((s) => path.basename(s)).filter((n) => fs.existsSync(path.join(claudeSkillsDir(env), n)));
  if (names.length) {
    removeSkills(names, env);
    log(`replaced earlier copies of the FicusRoot skills (${names.length})`);
  }
}

/**
 * Connects Claude Code. Returns what was done (for uninstall) or a problem in plain words.
 * `marketplaceDir` is FicusRoot's own folder for the local plugin marketplace.
 */
export function connectClaude(
  c: ClientInfo,
  o: { node: string; indexJs: string; toolkit: string; version: string; edition: string; marketplaceDir: string; backupDir: string },
  env: NodeJS.ProcessEnv,
  log: (s: string) => void,
): { ok: true; change: ClientChange } | { ok: false; reason: string; snippet?: string } {
  const cli = claudeCli(env);
  if (cli) {
    writeMarketplace(o.marketplaceDir, o);
    removeEarlierManualSetup(cli, o.toolkit, env, log);
    runClaude(cli, ['plugin', 'marketplace', 'remove', MARKETPLACE], env); // from an earlier install; fine if missing
    const added = runClaude(cli, ['plugin', 'marketplace', 'add', o.marketplaceDir], env);
    const installed = added.ok && runClaude(cli, ['plugin', 'install', `${PLUGIN}@${MARKETPLACE}`, '--scope', 'user', '-y'], env);
    if (added.ok && installed && installed.ok) return { ok: true, change: { client: 'claude', method: 'claude-plugin' } };
    // Older Claude Code without plugin commands: the classic way
    runClaude(cli, ['plugin', 'marketplace', 'remove', MARKETPLACE], env);
    runClaude(cli, ['mcp', 'remove', 'ficusroot', '--scope', 'user'], env);
    const mcp = runClaude(cli, ['mcp', 'add', '--scope', 'user', 'ficusroot', '--', o.node, o.indexJs], env);
    if (!mcp.ok) return { ok: false, reason: `"claude mcp add" failed: ${mcp.out.split('\n')[0] ?? ''}` };
    return { ok: true, change: { client: 'claude', method: 'claude-mcp', skills: copySkills(o.toolkit, env) } };
  }
  // Only the VS Code extension (no claude command on PATH): edit ~/.claude.json carefully
  const r = addToConfig(c, serverEntry('claude', o.node, o.indexJs), o.backupDir);
  if (!r.ok) return r;
  return { ok: true, change: { ...r.change, skills: copySkills(o.toolkit, env) } };
}

/** Undoes `connectClaude`. Returns a line for the uninstall summary. */
export function disconnectClaude(change: ClientChange, env: NodeJS.ProcessEnv): string {
  const cli = claudeCli(env);
  if (change.method === 'claude-plugin') {
    if (!cli) return 'Claude Code: the claude command was not found. In Claude Code, run: /plugin uninstall ficusroot@ficusroot';
    runClaude(cli, ['plugin', 'uninstall', `${PLUGIN}@${MARKETPLACE}`, '--scope', 'user', '-y'], env);
    runClaude(cli, ['plugin', 'marketplace', 'remove', MARKETPLACE], env);
    return 'Claude Code: plugin removed';
  }
  removeSkills(change.skills, env);
  if (change.method === 'claude-mcp') {
    if (!cli) return 'Claude Code: skills removed. The claude command was not found: run "claude mcp remove ficusroot --scope user"';
    runClaude(cli, ['mcp', 'remove', 'ficusroot', '--scope', 'user'], env);
    return 'Claude Code: server and skills removed';
  }
  const res = removeFromConfig(change, 'mcpServers');
  return `Claude Code: ${res === 'restored' ? 'settings restored from the backup' : res === 'removed' ? 'FicusRoot entry removed' : res === 'deleted' ? 'settings file removed (FicusRoot had created it)' : res === 'not-found' ? 'nothing to remove' : res}; skills removed`;
}
