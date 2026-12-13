/**
 * `ficusroot install` (run by Install.cmd / install.sh from the unzipped download), `ficusroot connect`
 * and `ficusroot uninstall`. Everything goes into the user's own FicusRoot folder (no admin rights):
 * the toolkit, the `ficusroot` command, the license key, backups of AI tool settings and install.json,
 * the record of every change, which `uninstall` uses to undo exactly those changes.
 */
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline/promises';
import { detectInstalledChannel } from '../../core/browser.js';
import { ficusrootHome, licenseFilePath } from '../../core/paths.js';
import type { ProModule } from '../../edition.js';
import { connectClaude, disconnectClaude } from './claude.js';
import { CLIENT_IDS, addToConfig, clientList, homeDir, removeFromConfig, serverEntry, type ClientChange, type ClientId } from './clients.js';

export interface InstallManifest {
  version: string;
  edition: 'free' | 'pro';
  installedAt: string;
  node: string;
  /** install.ps1 / install.sh downloaded Node into <home>/node */
  nodeInstalled: boolean;
  toolkit: string;
  bin: string;
  pathAdded: boolean;
  /** macOS/Linux: shell startup files that got the PATH line */
  shellFiles: string[];
  practice?: { dir: string; created: boolean };
  clients: ClientChange[];
}

export interface InstallOptions {
  /** The toolkit folder of the unzipped download (this running copy) */
  source: string;
  version: string;
  edition: 'free' | 'pro';
  pro: ProModule | null;
  silent: boolean;
  licenseKey?: string;
  /** "all" (default: every detected tool), "none", or a comma list of client ids */
  clients?: string;
  demo: boolean;
  path: boolean;
  nodeInstalled: boolean;
  installBrowser: boolean;
  env?: NodeJS.ProcessEnv;
}

const PATH_MARK = '# Added by FicusRoot (ficusroot uninstall removes this line)';

export function manifestPath(env: NodeJS.ProcessEnv = process.env): string {
  return path.join(ficusrootHome(env), 'install.json');
}

export function readManifest(env: NodeJS.ProcessEnv = process.env): InstallManifest | undefined {
  try {
    return JSON.parse(fs.readFileSync(manifestPath(env), 'utf8')) as InstallManifest;
  } catch {
    return undefined;
  }
}

function writeManifest(m: InstallManifest, env: NodeJS.ProcessEnv): void {
  fs.mkdirSync(path.dirname(manifestPath(env)), { recursive: true });
  fs.writeFileSync(manifestPath(env), `${JSON.stringify(m, null, 2)}\n`);
}

const say = (s = '') => console.log(s ? `  ${s}` : '');
const ok = (s: string) => say(`[ OK ] ${s}`);
const warn = (s: string, fix?: string) => {
  say(`[WARN] ${s}`);
  if (fix) say(`       -> ${fix}`);
};

async function ask(question: string, def: boolean, interactive: boolean): Promise<boolean> {
  if (!interactive) return def;
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  try {
    const a = (await rl.question(`  ${question} ${def ? '[Y/n]' : '[y/N]'} `)).trim().toLowerCase();
    return a ? a.startsWith('y') || a.startsWith('j') : def;
  } finally {
    rl.close();
  }
}

async function askText(question: string, interactive: boolean): Promise<string> {
  if (!interactive) return '';
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  try {
    return (await rl.question(`  ${question} `)).trim();
  } finally {
    rl.close();
  }
}

/** Adds <home>/bin to the user's PATH (Windows: the user environment; macOS/Linux: shell startup files). */
function addToPath(bin: string, env: NodeJS.ProcessEnv): { added: boolean; shellFiles: string[] } {
  if (process.platform === 'win32') {
    // [Environment] keeps the full PATH (setx would cut it at 1024 characters) and tells open programs about the change.
    const ps =
      "$p=[Environment]::GetEnvironmentVariable('Path','User'); if (-not $p) { $p='' }; $d=$env:FR_BIN; " +
      "if (($p -split ';') -notcontains $d) { $n = if ($p) { $p.TrimEnd(';') + ';' + $d } else { $d }; [Environment]::SetEnvironmentVariable('Path',$n,'User'); 'added' } else { 'present' }";
    const r = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], { encoding: 'utf8', env: { ...env, FR_BIN: bin }, windowsHide: true });
    return { added: r.status === 0 && /added|present/.test(r.stdout), shellFiles: [] };
  }
  const home = homeDir(env);
  const line = `export PATH="${bin}:$PATH" ${PATH_MARK}`;
  const candidates = ['.zshrc', '.bashrc', '.profile'].map((f) => path.join(home, f)).filter((f) => fs.existsSync(f));
  const files = candidates.length ? candidates : [path.join(home, '.profile')];
  for (const f of files) {
    const text = fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : '';
    if (!text.includes(PATH_MARK)) fs.appendFileSync(f, `${text && !text.endsWith('\n') ? '\n' : ''}${line}\n`);
  }
  return { added: true, shellFiles: files };
}

function removeFromPath(m: InstallManifest, env: NodeJS.ProcessEnv): void {
  if (process.platform === 'win32') {
    const ps =
      "$p=[Environment]::GetEnvironmentVariable('Path','User'); if ($p) { $d=$env:FR_BIN; " +
      "$n = ($p -split ';' | Where-Object { $_ -and $_ -ne $d }) -join ';'; if ($n -ne $p) { [Environment]::SetEnvironmentVariable('Path',$n,'User') } }";
    spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], { env: { ...env, FR_BIN: m.bin }, windowsHide: true });
    return;
  }
  for (const f of m.shellFiles) {
    if (!fs.existsSync(f)) continue;
    const kept = fs.readFileSync(f, 'utf8').split('\n').filter((l) => !l.includes(PATH_MARK));
    fs.writeFileSync(f, kept.join('\n'));
  }
}

function writeShim(bin: string, node: string, cliJs: string): string {
  fs.mkdirSync(bin, { recursive: true });
  if (process.platform === 'win32') {
    const file = path.join(bin, 'ficusroot.cmd');
    fs.writeFileSync(file, `@echo off\r\n"${node}" "${cliJs}" %*\r\n`);
    return file;
  }
  const file = path.join(bin, 'ficusroot');
  fs.writeFileSync(file, `#!/bin/sh\nexec "${node}" "${cliJs}" "$@"\n`, { mode: 0o755 });
  return file;
}

/** Connects the chosen AI tools. `only`: undefined = every detected tool. Returns the changes and lines for the summary. */
export function connectClients(
  o: { node: string; toolkit: string; version: string; edition: string; only?: ClientId[]; env: NodeJS.ProcessEnv },
): { changes: ClientChange[]; problems: Array<{ name: string; reason: string; snippet?: string }> } {
  const home = ficusrootHome(o.env);
  const indexJs = path.join(o.toolkit, 'dist', 'src', 'index.js');
  const backupDir = path.join(home, 'backups', new Date().toISOString().replace(/[:.]/g, '-'));
  const changes: ClientChange[] = [];
  const problems: Array<{ name: string; reason: string; snippet?: string }> = [];
  for (const c of clientList(o.env)) {
    if (o.only ? !o.only.includes(c.id) : !c.installed) continue;
    if (c.id === 'claude') {
      const r = connectClaude(c, { node: o.node, indexJs, toolkit: o.toolkit, version: o.version, edition: o.edition, marketplaceDir: path.join(home, 'claude-plugin'), backupDir }, o.env, (s) => say(`       ${s}`));
      if (r.ok) {
        changes.push(r.change);
        ok(`Claude Code: connected (${r.change.method === 'claude-plugin' ? 'as a plugin with the skills' : r.change.method === 'claude-mcp' ? 'server + skills' : 'settings file + skills'})`);
      } else problems.push({ name: c.name, reason: r.reason, snippet: r.snippet });
      continue;
    }
    const r = addToConfig(c, serverEntry(c.id, o.node, indexJs), backupDir);
    if (r.ok) {
      changes.push(r.change);
      ok(`${c.name}: connected`);
    } else problems.push({ name: c.name, reason: r.reason, snippet: r.snippet });
  }
  for (const p of problems) {
    warn(`${p.name}: not connected. ${p.reason}`, p.snippet ? 'Add this to that file yourself (keep what is already there):' : undefined);
    if (p.snippet) for (const l of p.snippet.split('\n')) say(`         ${l}`);
  }
  return { changes, problems };
}

function parseClients(value: string | undefined): ClientId[] | undefined | 'none' {
  if (!value || value === 'all') return undefined;
  if (value === 'none') return 'none';
  const aliases: Record<string, ClientId> = { 'claude-code': 'claude', copilot: 'vscode', code: 'vscode', desktop: 'claude-desktop', claudedesktop: 'claude-desktop' };
  return value.split(',').map((s) => s.trim().toLowerCase()).map((s) => aliases[s] ?? (s as ClientId)).filter((s) => CLIENT_IDS.includes(s));
}

/** A ready Playwright project next to the user's files, so the first test needs no npm install. */
function createPractice(toolkit: string, env: NodeJS.ProcessEnv): { dir: string; created: boolean; channel?: string } {
  const dir = path.join(homeDir(env), 'FicusRoot-Practice');
  const channel = detectInstalledChannel();
  if (fs.existsSync(dir)) return { dir, created: false, channel };
  fs.cpSync(path.join(toolkit, 'examples', 'demo-project'), dir, { recursive: true });
  // Playwright from the toolkit's own (pre-installed) dependencies
  for (const pkg of ['@playwright/test', 'playwright', 'playwright-core']) {
    const from = path.join(toolkit, 'node_modules', ...pkg.split('/'));
    if (fs.existsSync(from)) fs.cpSync(from, path.join(dir, 'node_modules', ...pkg.split('/')), { recursive: true });
  }
  const example = fs.existsSync(path.join(dir, '.env.example')) ? fs.readFileSync(path.join(dir, '.env.example'), 'utf8') : 'TEST_ENV=dev\n';
  fs.writeFileSync(path.join(dir, '.env'), `${example.trimEnd()}\n# Set by the FicusRoot installer: the browser found on this PC (empty = Playwright's own Chromium)\nPLAYWRIGHT_CHANNEL=${channel ?? ''}\n`);
  return { dir, created: true, channel };
}

function startDemoWindow(node: string, cliJs: string): boolean {
  try {
    if (process.platform === 'win32') {
      // "start" opens a new console window that stays open after the installer closes.
      spawn('cmd.exe', ['/d', '/s', '/c', `"start "FicusRoot demo shop" "${node}" "${cliJs}" demo --restart"`], { windowsVerbatimArguments: true, detached: true, stdio: 'ignore' }).unref();
      return true;
    }
  } catch {
    /* fall through */
  }
  return false;
}

/** Wraps text at spaces; a single word longer than the line (a long path) gets a line of its own. */
export function wrapText(text: string, width: number): string[] {
  const out: string[] = [];
  let current = '';
  for (const word of text.split(' ')) {
    if (current && `${current} ${word}`.length > width) {
      out.push(current);
      current = word;
    } else current = current ? `${current} ${word}` : word;
  }
  if (current) out.push(current);
  return out;
}

/** The prompt to paste is plain text without borders, so copying it doesn't pick up box characters. */
export function firstWinText(practice: string, demoStarted: boolean): string[] {
  const prompt = `Use FicusRoot to write a test that logs in as demo / demo123 and adds a backpack to the cart on http://localhost:5179. My test project is ${practice}`;
  return [
    '=================================== Your first win ===================================',
    demoStarted ? '1. The demo shop is starting in a new window. Keep that window open.' : '1. Open a NEW terminal and start the demo shop:  ficusroot demo',
    '2. Restart your AI tool (Claude Code, VS Code with Copilot in Agent mode, or Cursor),',
    '   open its chat and paste this:',
    '',
    ...wrapText(prompt, 78).map((l) => `     ${l}`),
    '',
    '======================================================================================',
  ];
}

function firstWinBox(practice: string, demoStarted: boolean): void {
  for (const l of firstWinText(practice, demoStarted)) say(l);
}

/** Finds an installed package folder by walking up from `from` (npm hoists deps next to the package, not inside it). */
function findPackageDir(name: string, from: string): string | undefined {
  let dir = path.resolve(from);
  for (;;) {
    const candidate = path.join(dir, 'node_modules', ...name.split('/'));
    if (fs.existsSync(path.join(candidate, 'package.json'))) return candidate;
    const parent = path.dirname(dir);
    if (parent === dir) return undefined;
    dir = parent;
  }
}

/**
 * Makes the copied toolkit self-contained. The zip ships node_modules inside
 * the toolkit, but an npm/npx install hoists production dependencies beside
 * the package, so copying the package folder alone would lose them. Copies
 * the full production dependency closure into <toolkit>/node_modules.
 * Returns the names that could not be found.
 */
export function ensureProductionDeps(source: string, toolkit: string): string[] {
  let rootDeps: Record<string, string>;
  try {
    rootDeps = (JSON.parse(fs.readFileSync(path.join(source, 'package.json'), 'utf8')) as { dependencies?: Record<string, string> }).dependencies ?? {};
  } catch {
    return [];
  }
  const missing: string[] = [];
  const versionOf = (dir: string): string => {
    try {
      return (JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8')) as { version?: string }).version ?? '';
    } catch {
      return '';
    }
  };
  // Queue entries carry where to resolve from and where the copy belongs, so a
  // nested different version lands in the dependent's own node_modules instead
  // of silently reusing a wrong hoisted version.
  interface Job { name: string; resolveFrom: string; destParent: string; required: boolean }
  const queue: Job[] = Object.keys(rootDeps).map((name) => ({ name, resolveFrom: source, destParent: toolkit, required: true }));
  const done = new Set<string>();
  while (queue.length) {
    const job = queue.shift()!;
    const dest = path.join(job.destParent, 'node_modules', ...job.name.split('/'));
    const found = findPackageDir(job.name, job.resolveFrom);
    if (!found) {
      if (job.required && !fs.existsSync(path.join(dest, 'package.json'))) missing.push(job.name);
      continue;
    }
    // Reuse an identical copy already at the toolkit root instead of nesting a duplicate.
    const rootDest = path.join(toolkit, 'node_modules', ...job.name.split('/'));
    if (path.resolve(dest) !== path.resolve(rootDest) && versionOf(rootDest) && versionOf(rootDest) === versionOf(found)) continue;
    const key = `${dest}@${versionOf(found)}`;
    if (done.has(key)) continue;
    done.add(key);
    if (path.resolve(found) !== path.resolve(dest) && versionOf(dest) !== versionOf(found)) {
      fs.rmSync(dest, { recursive: true, force: true });
      fs.cpSync(found, dest, { recursive: true, dereference: true });
    }
    try {
      const pkg = JSON.parse(fs.readFileSync(path.join(found, 'package.json'), 'utf8')) as {
        dependencies?: Record<string, string>;
        optionalDependencies?: Record<string, string>;
        peerDependencies?: Record<string, string>;
        peerDependenciesMeta?: Record<string, { optional?: boolean }>;
      };
      for (const dep of Object.keys(pkg.dependencies ?? {})) queue.push({ name: dep, resolveFrom: found, destParent: dest, required: true });
      for (const dep of Object.keys(pkg.optionalDependencies ?? {})) queue.push({ name: dep, resolveFrom: found, destParent: dest, required: false });
      for (const dep of Object.keys(pkg.peerDependencies ?? {})) {
        if (!pkg.peerDependenciesMeta?.[dep]?.optional) queue.push({ name: dep, resolveFrom: found, destParent: toolkit, required: false });
      }
    } catch {
      /* a package without readable metadata still copied; Node will report it if broken */
    }
  }
  return [...new Set(missing)];
}

export async function runInstall(o: InstallOptions): Promise<number> {
  const env = o.env ?? process.env;
  const interactive = !o.silent && Boolean(process.stdin.isTTY);
  const home = ficusrootHome(env);
  const toolkit = path.join(home, 'toolkit');
  const bin = path.join(home, 'bin');
  const previous = readManifest(env);
  const label = o.edition === 'pro' ? 'Pro' : 'Free';
  say();
  say(`FicusRoot ${label} ${o.version}: installing for ${path.basename(homeDir(env))} (no admin rights needed)`);
  say();

  // 1. The toolkit into the per-user folder (the download folder can be deleted afterwards)
  // A Free update (e.g. `npx @ficusroot/testsprout setup`) must not wipe an
  // activated Pro overlay: preserve it when it matches this core version.
  let effectiveEdition = o.edition;
  if (path.resolve(o.source).toLowerCase() !== path.resolve(toolkit).toLowerCase()) {
    if (previous) say(`Found FicusRoot ${previous.edition === 'pro' ? 'Pro' : 'Free'} ${previous.version}: updating it and keeping your settings${previous.edition === 'free' && o.edition === 'pro' ? ' (upgrade to Pro)' : ''}.`);
    const next = `${toolkit}.new`;
    try {
      fs.rmSync(next, { recursive: true, force: true });
      fs.cpSync(o.source, next, { recursive: true });
      const missing = ensureProductionDeps(o.source, next);
      if (missing.length) {
        fs.rmSync(next, { recursive: true, force: true });
        say(`[FAIL] Some TestSprout parts are missing (${missing.join(', ')}), so nothing was changed.`);
        say('       -> Run the setup again: npx -y @ficusroot/testsprout setup   (or use the zip download from https://ficusroot.us)');
        return 1;
      }
      if (o.edition === 'free' && fs.existsSync(path.join(toolkit, 'dist', 'src', 'pro', 'index.js'))) {
        let artifactCore = '';
        try {
          artifactCore = (JSON.parse(fs.readFileSync(path.join(toolkit, 'pro-artifact.json'), 'utf8')) as { coreVersion?: string }).coreVersion ?? '';
        } catch {
          /* a Pro zip install has no artifact record; it was built for its own core */
          artifactCore = previous?.version ?? '';
        }
        const sameMinor = (v: string) => v.split('.').slice(0, 2).join('.') === o.version.split('.').slice(0, 2).join('.');
        if (artifactCore && sameMinor(artifactCore)) {
          for (const rel of ['dist/src/pro', 'skills/pro']) {
            const from = path.join(toolkit, ...rel.split('/'));
            if (fs.existsSync(from)) fs.cpSync(from, path.join(next, ...rel.split('/')), { recursive: true });
          }
          const record = path.join(toolkit, 'pro-artifact.json');
          if (fs.existsSync(record)) fs.copyFileSync(record, path.join(next, 'pro-artifact.json'));
          effectiveEdition = 'pro';
          say('Your activated Pro module was kept and works with this version.');
        } else {
          const keep = path.join(home, 'pro-overlay-previous');
          fs.rmSync(keep, { recursive: true, force: true });
          fs.mkdirSync(keep, { recursive: true });
          for (const rel of ['dist/src/pro', 'skills/pro']) {
            const from = path.join(toolkit, ...rel.split('/'));
            if (fs.existsSync(from)) fs.cpSync(from, path.join(keep, ...rel.split('/')), { recursive: true });
          }
          warn(
            `Your Pro module ${artifactCore ? `was built for core ${artifactCore}` : 'has no version record'}, so it was not carried into core ${o.version}. Free features work as before.`,
            'Activate Pro again to download the matching module. The old one is kept in the pro-overlay-previous folder.',
          );
        }
      }
      const old = `${toolkit}.old`;
      fs.rmSync(old, { recursive: true, force: true });
      if (fs.existsSync(toolkit)) fs.renameSync(toolkit, old);
      try {
        fs.renameSync(next, toolkit);
      } catch (e) {
        if (fs.existsSync(old) && !fs.existsSync(toolkit)) fs.renameSync(old, toolkit);
        throw e;
      }
      fs.rmSync(old, { recursive: true, force: true });
    } catch (e) {
      say(`[FAIL] Could not copy FicusRoot to ${toolkit}: ${(e as Error).message}`);
      say('       -> Close your AI tools (they may be using FicusRoot right now) and run the installer again.');
      return 1;
    }
  } else {
    if (fs.existsSync(path.join(toolkit, 'dist', 'src', 'pro', 'index.js'))) effectiveEdition = 'pro';
    say('This is the already-installed copy, so there is nothing to update from here.');
    say('To update, paste into a terminal:  npx -y @ficusroot/testsprout setup');
  }
  ok(`Installed to ${toolkit}`);

  // 2. The ficusroot command
  const cliJs = path.join(toolkit, 'dist', 'src', 'cli', 'ficusroot.js');
  const shim = writeShim(bin, process.execPath, cliJs);
  let pathAdded = previous?.pathAdded ?? false;
  let shellFiles = previous?.shellFiles ?? [];
  if (o.path) {
    const r = addToPath(bin, env);
    pathAdded = r.added;
    shellFiles = [...new Set([...shellFiles, ...r.shellFiles])];
    if (r.added) ok(`"ficusroot" command added (${shim}); it works in terminals opened from now on`);
    else warn('Could not add the ficusroot command to your PATH', `Use the full path instead: ${shim}`);
  }

  // 3. Pro: the license key (checked offline, saved to the FicusRoot folder)
  if (o.edition === 'pro' && o.pro) {
    let info = o.pro.licenseInfo();
    let key = o.licenseKey ?? '';
    if (!key && !info.ok && interactive) {
      say();
      say('Paste your FicusRoot Pro license key (from your purchase email), then press Enter.');
      key = await askText('License key (or just Enter to skip; Free features work without it):', interactive);
    }
    if (key) {
      const r = o.pro.activateLicense(key);
      if (!r.ok) {
        say(`[FAIL] ${r.summary}`);
        if (r.fix) say(`       -> ${r.fix}`);
        if (o.silent) return 3;
      }
      info = o.pro.licenseInfo();
    }
    if (info.ok) ok(info.summary);
    else warn(`No valid Pro license yet: ${info.summary}`, info.fix);
  } else if (effectiveEdition === 'free' && fs.existsSync(licenseFilePath(env))) {
    warn('This is the Free edition: your saved Pro key stays on this PC. Activate Pro to download the Pro module.');
  }

  // 4. AI tools
  say();
  const detected = clientList(env).filter((c) => c.installed);
  const wanted = parseClients(o.clients);
  let changes = previous?.clients ?? [];
  if (wanted !== 'none') {
    if (!detected.length && !wanted) {
      warn('No AI tool found on this PC (Claude Code, VS Code with Copilot, Cursor, Claude Desktop, Windsurf).', 'Install one, then run: ficusroot connect');
    } else {
      const names = (wanted ?? detected.map((c) => c.id)).map((id) => clientList(env).find((c) => c.id === id)!.name);
      say(`AI tools to connect: ${names.join(', ')}`);
      if (await ask('Connect FicusRoot to these now? (Each settings file is backed up first.)', true, interactive)) {
        const r = connectClients({ node: process.execPath, toolkit, version: o.version, edition: effectiveEdition, only: wanted, env });
        const touched = new Set(r.changes.map((c) => c.client));
        changes = [...changes.filter((c) => !touched.has(c.client)), ...r.changes];
      } else say('Skipped. Run "ficusroot connect" whenever you like.');
    }
  }

  // 5. Practice project + browser
  const practice = createPractice(toolkit, env);
  ok(practice.created ? `Practice project created: ${practice.dir}` : `Practice project kept: ${practice.dir}`);
  if (practice.channel) ok(`Browser: ${practice.channel === 'msedge' ? 'Microsoft Edge' : 'Google Chrome'} (already on this PC, no download)`);
  else if (o.installBrowser || (await ask("No Microsoft Edge or Google Chrome found. Download Playwright's Chromium now (about 150 MB)?", false, interactive))) {
    const pw = path.join(practice.dir, 'node_modules', 'playwright', 'cli.js');
    const r = spawnSync(process.execPath, [pw, 'install', 'chromium'], { stdio: 'inherit', env });
    if (r.status === 0) ok("Browser: Playwright's Chromium downloaded");
    else warn('The browser download failed', `Later, in ${practice.dir}, run: npx playwright install chromium`);
  } else warn('No browser found yet', 'Install Microsoft Edge or Google Chrome, or run in the practice project: npx playwright install chromium');

  writeManifest(
    {
      version: o.version,
      edition: effectiveEdition,
      installedAt: new Date().toISOString(),
      node: process.execPath,
      nodeInstalled: o.nodeInstalled || Boolean(previous?.nodeInstalled),
      toolkit,
      bin,
      pathAdded,
      shellFiles,
      practice: { dir: practice.dir, created: practice.created || Boolean(previous?.practice?.created) },
      clients: changes,
    },
    env,
  );

  // 6. Demo shop, health check, first win
  say();
  const demoStarted = o.demo && (await ask('Start the demo shop now (in a new window)?', true, interactive)) && startDemoWindow(process.execPath, cliJs);
  const doctor = spawnSync(process.execPath, [cliJs, 'doctor', '--after-install'], { stdio: 'inherit', env });
  firstWinBox(practice.dir, demoStarted);
  say();
  say('Remove everything again with: ficusroot uninstall');
  say();
  return doctor.status === 0 ? 0 : 1;
}

/** `ficusroot connect`: (re)connects AI tools, e.g. after installing Cursor later. */
export async function runConnect(o: { version: string; edition: string; toolkitFallback: string; clients?: string; env?: NodeJS.ProcessEnv }): Promise<number> {
  const env = o.env ?? process.env;
  const m = readManifest(env);
  const wanted = parseClients(o.clients);
  if (wanted === 'none') return 0;
  say();
  const r = connectClients({ node: m?.node ?? process.execPath, toolkit: m?.toolkit ?? o.toolkitFallback, version: o.version, edition: o.edition, only: wanted, env });
  if (!r.changes.length && !r.problems.length) warn('No AI tool found to connect.', 'Install Claude Code, VS Code with GitHub Copilot, Cursor, Claude Desktop or Windsurf, then run this again.');
  if (m) {
    const touched = new Set(r.changes.map((c) => c.client));
    writeManifest({ ...m, clients: [...m.clients.filter((c) => !touched.has(c.client)), ...r.changes] }, env);
  }
  say(r.changes.length ? 'Restart the connected AI tools so they load FicusRoot.' : '');
  say();
  return r.problems.length ? 1 : 0;
}

/** `ficusroot uninstall`: undoes exactly what the installer recorded in install.json. */
export async function runUninstall(o: { silent: boolean; removeLicense?: boolean; removePractice?: boolean; env?: NodeJS.ProcessEnv }): Promise<number> {
  const env = o.env ?? process.env;
  const interactive = !o.silent && Boolean(process.stdin.isTTY);
  const m = readManifest(env);
  const home = ficusrootHome(env);
  say();
  if (!m) {
    say(`FicusRoot was not installed with the installer on this PC (no ${manifestPath(env)}).`);
    say('If you connected it by hand, remove the "ficusroot" entry from your AI tool settings yourself.');
    say();
    return 1;
  }
  if (!(await ask(`Remove FicusRoot ${m.version} from this PC and from your AI tools?`, false, interactive)) && interactive) {
    say('Nothing was changed.');
    return 0;
  }
  const list = clientList(env);
  for (const change of [...m.clients].reverse()) {
    if (change.client === 'claude') {
      ok(disconnectClaude(change, env));
      continue;
    }
    const c = list.find((x) => x.id === change.client);
    const res = removeFromConfig(change, c?.key ?? 'mcpServers');
    const what = res === 'restored' ? 'settings restored from the backup' : res === 'deleted' ? 'settings file removed (FicusRoot had created it)' : res === 'removed' ? 'FicusRoot entry removed (your later changes kept)' : res === 'not-found' ? 'nothing to remove' : res;
    if (['restored', 'deleted', 'removed', 'not-found'].includes(res)) ok(`${c?.name ?? change.client}: ${what}`);
    else warn(`${c?.name ?? change.client}: ${what}`);
  }
  if (m.pathAdded) {
    removeFromPath(m, env);
    ok('"ficusroot" command removed from your PATH');
  }
  if (m.practice?.created && fs.existsSync(m.practice.dir)) {
    const del = o.removePractice ?? (await ask(`Also delete the practice project ${m.practice.dir} (with any tests you wrote there)?`, false, interactive));
    if (del) {
      fs.rmSync(m.practice.dir, { recursive: true, force: true });
      ok('Practice project deleted');
    } else say(`Kept your practice project: ${m.practice.dir}`);
  }
  const keepLicense = fs.existsSync(licenseFilePath(env)) && !(o.removeLicense ?? (await ask('Also delete your saved license key? (Keep it if you may install FicusRoot again.)', false, interactive)));
  // Everything else in the FicusRoot folder was created by the installer
  const remove = fs.readdirSync(home).filter((n) => !(keepLicense && n === 'license.key')).map((n) => path.join(home, n));
  if (process.platform === 'win32') {
    // This program itself (and maybe its Node.js) runs from that folder: Windows can't delete it until it exits.
    const targets = keepLicense ? remove : [home];
    const cmd = `ping -n 3 127.0.0.1 >nul & ${targets.map((t) => `rmdir /s /q "${t}" 2>nul & del /f /q "${t}" 2>nul`).join(' & ')}`;
    spawn('cmd.exe', ['/d', '/s', '/c', `"${cmd}"`], { windowsVerbatimArguments: true, detached: true, stdio: 'ignore', windowsHide: true }).unref();
  } else {
    for (const r of keepLicense ? remove : [home]) fs.rmSync(r, { recursive: true, force: true });
  }
  ok(keepLicense ? `FicusRoot removed. Your license key stays in ${licenseFilePath(env)}.` : `FicusRoot removed (${home}).`);
  say('Restart your AI tools so they stop looking for FicusRoot.');
  say();
  return 0;
}
