/**
 * The AI tools FicusRoot connects to, where their MCP settings live, and a safe way to add and remove
 * FicusRoot's entry:
 * - only the "ficusroot" entry is written; every other server and setting stays as it is
 * - a copy of the file is kept before the first change
 * - a file with comments (or anything that isn't plain JSON) is never rewritten: the user gets the snippet instead
 * - uninstall puts an untouched file back byte for byte, or removes only FicusRoot's entry if the user changed it since
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export type ClientId = 'claude' | 'vscode' | 'cursor' | 'claude-desktop' | 'windsurf';
export const CLIENT_IDS: ClientId[] = ['claude', 'vscode', 'cursor', 'claude-desktop', 'windsurf'];

export interface ClientInfo {
  id: ClientId;
  name: string;
  /** The MCP settings file FicusRoot's entry goes into */
  file: string;
  /** The top-level key that holds the servers */
  key: 'mcpServers' | 'servers';
  /** The tool looks installed (its settings folder exists) */
  installed: boolean;
}

/** What the installer changed in one AI tool, so uninstall can undo exactly that. */
export interface ClientChange {
  client: ClientId;
  method: 'json' | 'claude-plugin' | 'claude-mcp';
  file?: string;
  /** The file did not exist before: uninstall deletes it again (if untouched since) */
  created?: boolean;
  /** Copy of the file as it was before FicusRoot's first change */
  backup?: string;
  /** sha256 of the file as FicusRoot wrote it: if it still matches, uninstall restores the backup byte for byte */
  writtenHash?: string;
  /** Claude Code without the plugin: the skill folders FicusRoot copied */
  skills?: string[];
}

export function homeDir(env: NodeJS.ProcessEnv = process.env, platform: NodeJS.Platform = process.platform): string {
  return (platform === 'win32' ? env.USERPROFILE : env.HOME) || os.homedir();
}

function appDataDir(env: NodeJS.ProcessEnv, platform: NodeJS.Platform, home: string): string {
  if (platform === 'win32') return env.APPDATA || path.join(home, 'AppData', 'Roaming');
  if (platform === 'darwin') return path.join(home, 'Library', 'Application Support');
  return env.XDG_CONFIG_HOME || path.join(home, '.config');
}

/** The AI tools FicusRoot knows, with their settings files on this PC. */
export function clientList(env: NodeJS.ProcessEnv = process.env, platform: NodeJS.Platform = process.platform): ClientInfo[] {
  const home = homeDir(env, platform);
  const appData = appDataDir(env, platform, home);
  const list: Array<Omit<ClientInfo, 'installed'> & { hints: string[] }> = [
    { id: 'claude', name: 'Claude Code', file: path.join(home, '.claude.json'), key: 'mcpServers', hints: [path.join(home, '.claude'), path.join(home, '.claude.json')] },
    { id: 'vscode', name: 'VS Code (GitHub Copilot)', file: path.join(appData, 'Code', 'User', 'mcp.json'), key: 'servers', hints: [path.join(appData, 'Code')] },
    { id: 'cursor', name: 'Cursor', file: path.join(home, '.cursor', 'mcp.json'), key: 'mcpServers', hints: [path.join(home, '.cursor')] },
    { id: 'claude-desktop', name: 'Claude Desktop', file: path.join(appData, 'Claude', 'claude_desktop_config.json'), key: 'mcpServers', hints: [path.join(appData, 'Claude')] },
    { id: 'windsurf', name: 'Windsurf', file: path.join(home, '.codeium', 'windsurf', 'mcp_config.json'), key: 'mcpServers', hints: [path.join(home, '.codeium', 'windsurf')] },
  ];
  return list.map(({ hints, ...c }) => ({ ...c, installed: hints.some((h) => fs.existsSync(h)) }));
}

/** FicusRoot's server entry in the shape each tool expects. */
export function serverEntry(client: ClientId, node: string, indexJs: string): Record<string, unknown> {
  if (client === 'vscode') return { type: 'stdio', command: node, args: [indexJs] };
  if (client === 'claude') return { type: 'stdio', command: node, args: [indexJs], env: {} };
  return { command: node, args: [indexJs] };
}

const sha256 = (text: string) => crypto.createHash('sha256').update(text).digest('hex');

function readJson(file: string): { text: string; json: Record<string, unknown> } | { text: string; error: string } | undefined {
  if (!fs.existsSync(file)) return undefined;
  const text = fs.readFileSync(file, 'utf8');
  try {
    const json = text.trim() ? (JSON.parse(text.replace(/^\uFEFF/, '')) as unknown) : {};
    if (!json || typeof json !== 'object' || Array.isArray(json)) return { text, error: 'it is not a JSON object' };
    return { text, json: json as Record<string, unknown> };
  } catch {
    return { text, error: 'it has comments or is not plain JSON, so FicusRoot will not rewrite it' };
  }
}

/** Whether the tool's settings already have a "ficusroot" server (Claude Code: also per-project entries). */
export function hasOurServer(c: Pick<ClientInfo, 'file' | 'key'>): boolean {
  const r = readJson(c.file);
  if (!r || !('json' in r)) return false;
  if ((r.json[c.key] as Record<string, unknown> | undefined)?.ficusroot) return true;
  const projects = r.json.projects as Record<string, { mcpServers?: Record<string, unknown> }> | undefined;
  return Object.values(projects ?? {}).some((p) => p?.mcpServers?.ficusroot);
}

/** The JSON a user can paste by hand when FicusRoot can't (or shouldn't) edit the file. */
export function snippet(c: ClientInfo, entry: Record<string, unknown>): string {
  return JSON.stringify({ [c.key]: { ficusroot: entry } }, null, 2);
}

/**
 * Adds or replaces FicusRoot's entry. Other servers and settings are kept. A backup goes to `backupDir`
 * before the first change. Returns what was done, or why not (with the snippet to paste by hand).
 */
export function addToConfig(c: ClientInfo, entry: Record<string, unknown>, backupDir: string): { ok: true; change: ClientChange } | { ok: false; reason: string; snippet: string } {
  const before = readJson(c.file);
  if (before && 'error' in before) return { ok: false, reason: `${c.file}: ${before.error}`, snippet: snippet(c, entry) };
  const json = before?.json ?? {};
  const servers = json[c.key];
  if (servers !== undefined && (typeof servers !== 'object' || servers === null || Array.isArray(servers))) {
    return { ok: false, reason: `${c.file}: "${c.key}" is not a list of servers`, snippet: snippet(c, entry) };
  }
  let backup: string | undefined;
  if (before) {
    fs.mkdirSync(backupDir, { recursive: true });
    backup = path.join(backupDir, `${c.id}-${path.basename(c.file)}`);
    fs.writeFileSync(backup, before.text);
  }
  const next = { ...json, [c.key]: { ...((servers as Record<string, unknown>) ?? {}), ficusroot: entry } };
  const text = `${JSON.stringify(next, null, 2)}\n`;
  fs.mkdirSync(path.dirname(c.file), { recursive: true });
  fs.writeFileSync(c.file, text);
  return { ok: true, change: { client: c.id, method: 'json', file: c.file, created: !before, backup, writtenHash: sha256(text) } };
}

/** Undoes `addToConfig`: restores the original if the file is untouched since, otherwise removes only FicusRoot's entry. */
export function removeFromConfig(change: ClientChange, key: 'mcpServers' | 'servers'): 'restored' | 'deleted' | 'removed' | 'not-found' | string {
  if (!change.file || !fs.existsSync(change.file)) return 'not-found';
  const text = fs.readFileSync(change.file, 'utf8');
  if (change.writtenHash && sha256(text) === change.writtenHash) {
    if (change.created) {
      fs.rmSync(change.file);
      return 'deleted';
    }
    if (change.backup && fs.existsSync(change.backup)) {
      fs.copyFileSync(change.backup, change.file);
      return 'restored';
    }
  }
  const r = readJson(change.file);
  if (!r || 'error' in r) return `${change.file}: ${r && 'error' in r ? r.error : 'missing'}. Remove the "ficusroot" entry by hand.`;
  const servers = r.json[key] as Record<string, unknown> | undefined;
  if (!servers?.ficusroot) return 'not-found';
  delete servers.ficusroot;
  fs.writeFileSync(change.file, `${JSON.stringify(r.json, null, 2)}\n`);
  return 'removed';
}
