#!/usr/bin/env node
/**
 * The `ficusroot` command for end users. Output is plain ASCII ([ OK ] / [WARN] / [FAIL])
 * so it reads correctly in every Windows console.
 * Milestone 1: doctor, demo. More commands (activate, connect, uninstall…) arrive in Milestone 6.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawn, spawnSync } from 'node:child_process';
import { detectInstalledChannel, launchBrowser } from '../core/browser.js';
import { UserFacingError } from '../core/errors.js';
import { licenseFilePath } from '../core/paths.js';
import { clientList, hasOurServer, homeDir } from './setup/clients.js';
import { readManifest, runConnect, runInstall, runUninstall } from './setup/install.js';
import { installArtifact } from '../core/pro-artifact.js';
import { getHtmlReporter } from '../core/report-hooks.js';
import { loadPro } from '../edition.js';
import { markdownReportFor } from '../free/report-md.js';
import { allowedHosts } from '../core/safety.js';
import { VERSION } from '../server.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

type Status = 'OK' | 'WARN' | 'FAIL' | 'INFO';
const tag: Record<Status, string> = { OK: '[ OK ]', WARN: '[WARN]', FAIL: '[FAIL]', INFO: '[INFO]' };
let failures = 0;
function line(status: Status, what: string, fix?: string): void {
  if (status === 'FAIL') failures++;
  console.log(`  ${tag[status]} ${what}`);
  if (fix) console.log(`         -> ${fix}`);
}

/** Claude Code with FicusRoot as a plugin: enabled in ~/.claude/settings.json, not listed in ~/.claude.json. */
function claudePluginEnabled(): boolean {
  try {
    const settings = JSON.parse(fs.readFileSync(path.join(process.env.CLAUDE_CONFIG_DIR || path.join(homeDir(), '.claude'), 'settings.json'), 'utf8')) as { enabledPlugins?: Record<string, unknown> };
    return settings.enabledPlugins?.['ficusroot@ficusroot'] === true;
  } catch {
    return false;
  }
}

async function doctor(deep: boolean, afterInstall = false): Promise<number> {
  console.log(`\nFicusRoot Test Toolkit ${VERSION}: checking your setup\n`);
  const edition = process.env.FICUSROOT_EDITION !== 'free' && fs.existsSync(path.join(ROOT, 'dist', 'src', 'pro', 'index.js')) ? 'Pro' : 'Free';
  line('INFO', `Edition: ${edition}   Installed at: ${ROOT}`);

  const major = Number(process.versions.node.split('.')[0]);
  if (major >= 20) line('OK', `Node.js ${process.versions.node}`);
  else line('FAIL', `Node.js ${process.versions.node} is too old (need 20 or newer)`, 'Install the LTS version from https://nodejs.org or run: winget install OpenJS.NodeJS.LTS');

  const channel = detectInstalledChannel();
  if (deep) {
    try {
      const { browser, channel: used } = await launchBrowser();
      await browser.close();
      line('OK', `Browser launches: ${used === 'msedge' ? 'Microsoft Edge' : used === 'chrome' ? 'Google Chrome' : 'Playwright Chromium'}`);
    } catch {
      line('FAIL', 'No browser could be started', 'Install Microsoft Edge or Google Chrome, or run: npx playwright install chromium');
    }
  } else if (channel) {
    line('OK', `Browser: ${channel === 'msedge' ? 'Microsoft Edge' : 'Google Chrome'} found (no download needed)`);
  } else {
    line('WARN', 'No Edge or Chrome found. Playwright Chromium will be used if installed', 'Run once: npx playwright install chromium   (or run "ficusroot doctor --deep" to test)');
  }

  let connected = 0;
  for (const t of clientList()) {
    if (!t.installed) continue;
    if (hasOurServer(t) || (t.id === 'claude' && claudePluginEnabled())) {
      connected++;
      line('OK', `${t.name}: connected${t.id === 'claude' && claudePluginEnabled() ? ' (plugin)' : ''}`);
    } else {
      line('WARN', `${t.name}: installed, but FicusRoot is not connected`, 'Run: ficusroot connect   (then restart that AI tool)');
    }
  }
  if (connected === 0) {
    line('FAIL', 'No AI tool is connected to FicusRoot yet', 'Run: ficusroot connect   (or see INSTALL.md, "Connect your AI tool by hand")');
  }

  line('INFO', `Websites FicusRoot may open: ${allowedHosts().join(', ')}`, 'To add your app, set FICUSROOT_ALLOWED_HOSTS (e.g. app.mycompany.com) and restart your AI tool.');
  const pro = await loadPro();
  if (!pro) {
    line('INFO', 'License: not needed for the Free edition');
  } else {
    const l = pro.licenseInfo();
    const from = l.source === 'env' ? ' (from FICUSROOT_LICENSE_KEY)' : '';
    if (l.ok) line(l.status === 'valid' ? 'OK' : 'WARN', `License: ${l.summary}${from}`, l.fix);
    // Free features keep working without a key, so a missing key is a warning; a broken or expired one is a failure.
    else line(l.reason === 'no-license' ? 'WARN' : 'FAIL', `License: ${l.summary}${from}`, l.fix);
  }
  if (pro?.describeApproval) {
    try {
      const a = pro.describeApproval(process.cwd());
      line(
        'INFO',
        `Heal approval: ${a.mode} (${a.source === 'default' ? 'default' : `set by ${a.source}`}). ${a.meaning}`,
        'To change it for a project, add ficusroot.config.json with { "approval": "chat" | "dialog" | "auto-high-confidence" } (run doctor in that folder to check).',
      );
    } catch (e) {
      line('FAIL', 'Heal approval setting is invalid', e instanceof UserFacingError ? e.toText() : String(e));
    }
  }

  try {
    const res = await fetch('http://localhost:5179/__version', { signal: AbortSignal.timeout(800) });
    const v = (await res.json()) as { version?: string };
    line('OK', `Demo app running at http://localhost:5179 (${v.version})`);
  } catch {
    line('INFO', 'Demo app is not running', 'Start it with: ficusroot demo');
  }

  console.log(
    failures
      ? `\n  ${failures} problem(s) found. Follow the "->" hints above.\n`
      : afterInstall
        ? '\n  All good!\n'
        : '\n  All good! Restart your AI tool, then try the first win in docs/QUICKSTART.md.\n',
  );
  return failures ? 1 : 0;
}

/** ficusroot activate <key> [--pro-artifact <file-or-folder>]: checks a Pro key and saves it.
 * With --pro-artifact (the signed Pro module handed out after purchase) the module is verified
 * and installed first; if the key then fails, the previous state is restored exactly. */
async function activate(args: string[]): Promise<number> {
  const value = (name: string) => {
    const eq = args.find((a) => a.startsWith(`--${name}=`));
    if (eq) return eq.slice(name.length + 3);
    const i = args.indexOf(`--${name}`);
    return i >= 0 ? args[i + 1] : undefined;
  };
  if (args.includes('--pro-artifact') && !value('pro-artifact')) {
    console.log('\n  [FAIL] --pro-artifact needs the Pro download file after it.');
    console.log('         -> Example: ficusroot activate <key> --pro-artifact testsprout-pro.zip\n');
    return 1;
  }
  const artifact = value('pro-artifact');
  const allowUnsignedDev = args.includes('--allow-unsigned-dev');
  const key = (args.filter((a, i) => !a.startsWith('--') && args[i - 1] !== '--pro-artifact').join('') || process.env.FICUSROOT_ACTIVATE_KEY || '').replace(/\s+/g, '');
  if (!key) {
    console.log('\n  Usage: ficusroot activate <your license key>');
    console.log('  The key is in your purchase email. It starts with "FR1-" and is one long line.\n');
    return 1;
  }
  if (!key.startsWith('FR1-')) {
    console.log('\n  [FAIL] This is not a FicusRoot license key (it should start with "FR1-").');
    console.log('         -> Copy the whole key from your purchase email.\n');
    return 1;
  }
  if (artifact) {
    const toolkit = readManifest()?.toolkit ?? ROOT;
    // Compatibility is against the INSTALLED core being overlaid, not this CLI.
    let targetCore = VERSION;
    try {
      targetCore = (JSON.parse(fs.readFileSync(path.join(toolkit, 'package.json'), 'utf8')) as { version?: string }).version ?? VERSION;
    } catch { /* fall back to this CLI's version */ }
    const licenseFile = licenseFilePath();
    const previousLicense = fs.existsSync(licenseFile) ? fs.readFileSync(licenseFile) : undefined;
    let installed;
    try {
      installed = installArtifact(toolkit, path.resolve(artifact), { coreVersion: targetCore, allowUnsignedDev });
    } catch (e) {
      console.log(`\n  [FAIL] ${e instanceof UserFacingError ? e.toText() : (e as Error).message}`);
      console.log('  Nothing was changed. Free features keep working.\n');
      return 1;
    }
    if (!installed.signed) console.log('\n  [WARN] Installed an UNSIGNED Pro module (--allow-unsigned-dev). Local staging only; never do this with a downloaded file.');
    // Verify + save the key with the newly installed Pro module itself.
    const cliJs = path.join(toolkit, 'dist', 'src', 'cli', 'ficusroot.js');
    const check = spawnSync(process.execPath, [cliJs, 'activate'], { encoding: 'utf8', env: { ...process.env, FICUSROOT_ACTIVATE_KEY: key } });
    if (check.status !== 0) {
      installed.rollback();
      if (previousLicense) fs.writeFileSync(licenseFile, previousLicense, { mode: 0o600 });
      else fs.rmSync(licenseFile, { force: true });
      process.stdout.write(check.stdout ?? '');
      if (check.stderr) process.stderr.write(check.stderr);
      console.log('  The Pro module was removed again; nothing else was changed.\n');
      return check.status ?? 1;
    }
    installed.commit();
    process.stdout.write(check.stdout ?? '');
    console.log(`  [ OK ] TestSprout Pro module ${installed.version} installed.`);
    // Refresh AI tool connections so the Pro skills are picked up too. A
    // connect problem must not undo a verified activation.
    try {
      await runConnect({ version: targetCore, edition: 'pro', toolkitFallback: toolkit });
    } catch {
      console.log('  [WARN] Pro is active, but refreshing AI tool connections failed. Run: ficusroot connect');
    }
    return 0;
  }
  const pro = await loadPro();
  if (!pro) {
    // The Free edition has no Pro code to check the key with. Keep it, so activation is the only step left.
    const file = licenseFilePath();
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, `${key}\n`, { mode: 0o600 });
    console.log(`\n  Saved your key to ${file}.`);
    console.log('  The Pro module is not installed yet, so Free features keep working and Pro tools stay locked.');
    console.log('  Follow the activation steps in your purchase email: they download the signed Pro module');
    console.log('  for this PC and finish with this same command. Then restart your AI tool.\n');
    return 0;
  }
  const r = pro.activateLicense(key);
  if (!r.ok) {
    console.log(`\n  [FAIL] ${r.summary}`);
    if (r.fix) console.log(`         -> ${r.fix}`);
    console.log('  Nothing was changed.\n');
    return 1;
  }
  console.log(`\n  ${r.status === 'valid' ? '[ OK ]' : '[WARN]'} ${r.summary}`);
  if (r.fix) console.log(`         -> ${r.fix}`);
  console.log(`  Saved to ${r.savedTo}.`);
  if (process.env.FICUSROOT_LICENSE_KEY?.trim()) {
    console.log('  [WARN] FICUSROOT_LICENSE_KEY is set on this PC and is used before the saved key.');
    console.log('         -> Remove that variable, or put this new key in it.');
  }
  console.log('  Restart your AI tool so FicusRoot Pro picks up the key.\n');
  return 0;
}

/** The demo shop's version on that port, or undefined when none answers. */
async function runningShop(port: number): Promise<string | undefined> {
  try {
    const res = await fetch(`http://127.0.0.1:${port}/__version`, { signal: AbortSignal.timeout(800) });
    const body = (await res.json()) as { app?: string; version?: string };
    return body.app === 'ficus-demo-shop' ? (body.version ?? '?') : undefined;
  } catch {
    return undefined;
  }
}

/** Asks the shop on that port to stop and waits until the port is free. false: it can't be stopped this way (an older shop). */
async function stopShop(port: number): Promise<boolean> {
  try {
    const res = await fetch(`http://127.0.0.1:${port}/__shutdown`, { method: 'POST', headers: { 'x-ficusroot': 'restart' }, signal: AbortSignal.timeout(2000) });
    if (!res.ok) return false;
  } catch {
    return false;
  }
  for (let i = 0; i < 50; i++) {
    if (!(await runningShop(port))) return true;
    await new Promise((r) => setTimeout(r, 100));
  }
  return false;
}

/** The one command that frees a port on this platform (for shops that can't be stopped with --restart). */
function stopCommand(port: number): string {
  return process.platform === 'win32'
    ? `Get-NetTCPConnection -LocalPort ${port} -State Listen | ForEach-Object { Stop-Process -Id $_.OwningProcess }`
    : `kill $(lsof -ti tcp:${port})`;
}

async function demo(args: string[]): Promise<void> {
  const version = args.includes('--v2') ? 'v2' : 'v1';
  const restart = args.includes('--restart');
  const portIdx = args.indexOf('--port');
  const port = portIdx >= 0 ? Number(args[portIdx + 1]) : 5179;
  const again = `ficusroot demo${version === 'v2' ? ' --v2' : ''}${portIdx >= 0 ? ` --port ${port}` : ''}`;
  // A shop already running on the port is the #1 source of "I still see the old version".
  const running = await runningShop(port);
  if (running && running === version && !restart) {
    console.log(`\n  A demo shop (${running}) is already running at http://localhost:${port}.`);
    console.log('  Nothing to do: just open that address in your browser.\n');
    return;
  }
  if (running && !restart) {
    console.log(`\n  A demo shop (${running}) is ALREADY running at http://localhost:${port}, so ${version} can't start.`);
    console.log(`  To switch to ${version}, run:  ${again} --restart`);
    console.log('  It stops the old shop (wherever it runs) and starts this one.\n');
    process.exitCode = 1;
    return;
  }
  if (running) {
    if (!(await stopShop(port))) {
      console.log(`\n  The demo shop (${running}) on port ${port} could not be stopped from here (it was started by an older FicusRoot).`);
      console.log(`  Stop it with this command${process.platform === 'win32' ? ' in PowerShell' : ''}, then run "${again}" again:`);
      console.log(`    ${stopCommand(port)}\n`);
      process.exitCode = 1;
      return;
    }
    console.log(`\n  Stopped the demo shop (${running}) that was running on port ${port}.`);
  }
  const mod = (await import(pathToFileURL(path.join(ROOT, 'examples', 'demo-app', 'server.mjs')).href)) as {
    startDemo: (o: { version: string; port: number; tries?: number; onShutdown?: () => void }) => Promise<{ url: string }>;
  };
  let url: string;
  try {
    ({ url } = await mod.startDemo({
      version,
      port,
      tries: 1,
      onShutdown: () => console.log('\n  Stopped: "ficusroot demo --restart" started another version on this port.\n'),
    }));
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== 'EADDRINUSE') throw e;
    // Something that isn't the demo shop holds the port: --restart can't (and mustn't) stop it.
    console.log(`\n  Port ${port} is used by another program (not the FicusRoot demo shop), so the shop can't start there.`);
    console.log(`  Close that program, or start the shop on another port:  ficusroot demo${version === 'v2' ? ' --v2' : ''} --port ${port + 1}`);
    console.log(`  (Your tests then need BASE_URL=http://localhost:${port + 1}.)\n`);
    process.exitCode = 1;
    return;
  }
  console.log(`\n  Ficus Shop demo (${version}) is running at ${url}`);
  console.log('  Login: demo / demo123   ·   Press Ctrl+C to stop');
  if (version === 'v1') console.log('  Tip: "ficusroot demo --v2" starts the new release (renamed buttons + one real bug).');
  console.log('');
}

/** ficusroot report [projectDir] [--md] [--no-open]: creates the report from the latest run and opens it. */
async function report(args: string[]): Promise<void> {
  const dirArg = args.find((a) => !a.startsWith('--'));
  const dir = path.resolve(dirArg ?? process.cwd());
  const pro = await loadPro();
  pro?.installHooks();
  const reporter = getHtmlReporter();
  try {
    let file: string;
    if (reporter && !args.includes('--md')) {
      file = reporter(dir);
    } else {
      file = path.join(dir, 'ficusroot-report', 'summary.md');
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, markdownReportFor(dir, undefined, reporter ? 'plain' : 'upsell'));
      if (!reporter) console.log('\n  The branded HTML report is part of FicusRoot Pro (https://ficusroot.us). Created the Markdown summary instead.');
    }
    console.log(`\n  Report created: ${file}\n`);
    if (!args.includes('--no-open')) openFile(file);
  } catch (e) {
    console.log(`\n  ${e instanceof UserFacingError ? e.toText() : (e as Error).message}\n`);
    process.exitCode = 1;
  }
}

function openFile(file: string): void {
  const [cmd, cmdArgs] =
    process.platform === 'win32' ? ['cmd', ['/c', 'start', '""', `"${file}"`]] : process.platform === 'darwin' ? ['open', [file]] : ['xdg-open', [file]];
  spawn(cmd as string, cmdArgs as string[], { detached: true, stdio: 'ignore', windowsVerbatimArguments: process.platform === 'win32' }).unref();
}

function help(): void {
  console.log(`
FicusRoot Test Toolkit ${VERSION}

Usage:
  ficusroot setup [--yes]       Install or update TestSprout and connect your AI tools\n                                (the same command the website gives you: npx -y @ficusroot/testsprout setup)\n  ficusroot doctor [--deep]     Check your setup and show how to fix any problem
  ficusroot demo [--v2]         Start the demo shop (v2 = the "new release")
                [--restart]     ...and first stop a demo shop that is already running
  ficusroot report [folder]     Create the test report from the latest run and open it
                                (--md: Markdown summary, --no-open: don't open it)
  ficusroot activate <key>      Add or renew your TestSprout Pro license key\n                                (with --pro-artifact <file>: install the signed Pro module first)
  ficusroot connect [--clients claude,vscode,cursor,claude-desktop,windsurf]
                                Connect FicusRoot to your AI tools (e.g. after installing Cursor)
  ficusroot update              How to get the newest version
  ficusroot uninstall           Remove FicusRoot and its entries from your AI tools
  ficusroot --version
`);
}

const [cmd, ...rest] = process.argv.slice(2);
switch (cmd) {
  case 'doctor':
    process.exitCode = await doctor(rest.includes('--deep'), rest.includes('--after-install'));
    break;
  case 'activate':
    process.exitCode = await activate(rest);
    break;
  case 'setup':
  case 'install': {
    // `setup` is the public command (npx -y @ficusroot/testsprout setup, or the
    // installed ficusroot command). `install` is run by Install.cmd / install.sh
    // from the unzipped download. Both do the same per-user install/update.
    const value = (name: string) => {
      const i = rest.indexOf(`--${name}`);
      return i >= 0 ? rest[i + 1] : undefined;
    };
    const pro = await loadPro();
    process.exitCode = await runInstall({
      source: ROOT,
      version: VERSION,
      edition: pro ? 'pro' : 'free',
      pro,
      silent: rest.includes('--silent') || rest.includes('--yes') || rest.includes('-y'),
      licenseKey: value('license-key'),
      clients: value('clients'),
      demo: !rest.includes('--no-demo'),
      // FICUSROOT_NO_PATH=1: test runs of Install.cmd that must not change the real user PATH
      path: !rest.includes('--no-path') && process.env.FICUSROOT_NO_PATH !== '1',
      nodeInstalled: rest.includes('--node-installed'),
      installBrowser: rest.includes('--install-browser'),
    });
    break;
  }
  case 'connect': {
    const i = rest.indexOf('--clients');
    process.exitCode = await runConnect({ version: VERSION, edition: (await loadPro()) ? 'pro' : 'free', toolkitFallback: ROOT, clients: i >= 0 ? rest[i + 1] : undefined });
    break;
  }
  case 'uninstall':
    process.exitCode = await runUninstall({
      silent: rest.includes('--silent') || rest.includes('-y'),
      removeLicense: rest.includes('--remove-license') ? true : rest.includes('--keep-license') ? false : undefined,
      removePractice: rest.includes('--remove-practice') ? true : rest.includes('--keep-practice') ? false : undefined,
    });
    break;
  case 'update':
    console.log(`\n  You have TestSprout ${VERSION}. TestSprout never downloads anything by itself.`);
    console.log('  To update, paste this into a terminal:');
    console.log('    npx -y @ficusroot/testsprout setup');
    console.log('  No npm? Download the newest zip from https://ficusroot.us, unzip it and run Install.cmd (or install.sh).');
    console.log('  Either way it updates in place and keeps your AI tool connections, practice project,');
    console.log('  license key and activated Pro module.\n');
    break;
  case 'demo':
    await demo(rest);
    break;
  case 'report':
    await report(rest);
    break;
  case '--version':
  case '-v':
    console.log(VERSION);
    break;
  default:
    help();
    if (cmd && cmd !== 'help' && cmd !== '--help') process.exitCode = 1;
}
