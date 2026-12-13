import os from 'node:os';
import path from 'node:path';

/**
 * FicusRoot's per-user folder (no admin rights needed):
 * Windows %LOCALAPPDATA%\FicusRoot, macOS/Linux ~/.ficusroot.
 * The installer puts the toolkit in <home>/toolkit; the license key and small state files live here too.
 * FICUSROOT_HOME overrides it (tests, IT teams with roaming profiles).
 */
export function ficusrootHome(env: NodeJS.ProcessEnv = process.env, platform: NodeJS.Platform = process.platform): string {
  if (env.FICUSROOT_HOME) return path.resolve(env.FICUSROOT_HOME);
  if (platform === 'win32') return path.join(env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'), 'FicusRoot');
  return path.join(os.homedir(), '.ficusroot');
}

/** Where `ficusroot activate` saves the Pro key. FICUSROOT_LICENSE_KEY (env) takes priority over it. */
export function licenseFilePath(env: NodeJS.ProcessEnv = process.env): string {
  return path.join(ficusrootHome(env), 'license.key');
}

/** Small state the toolkit keeps between runs (e.g. the latest date seen by the license check). */
export function stateFilePath(env: NodeJS.ProcessEnv = process.env): string {
  return path.join(ficusrootHome(env), 'state.json');
}
