import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { log } from './core/log.js';

export type Edition = 'free' | 'pro';

/** The Pro license in plain words (filled in by the Pro module; the Free edition never has one). */
export interface LicenseInfo {
  ok: boolean;
  /** ok: fully valid, ending within 30 days, or in the 14-day grace period after it ended */
  status?: 'valid' | 'expiring' | 'grace';
  reason?: 'no-license' | 'invalid' | 'expired';
  summary: string;
  fix?: string;
  expires?: string;
  source?: 'env' | 'file';
}

/** What the Pro module (src/pro/index.ts, Pro edition only) must export. */
export interface ProModule {
  /** The license of this PC (FICUSROOT_LICENSE_KEY, then the saved key file). */
  licenseInfo(): LicenseInfo;
  /** Checks a key and, if it is valid (or only expired), saves it for `ficusroot activate`. */
  activateLicense(key: string): LicenseInfo & { savedTo?: string };
  /** Registers the real Pro tools and returns their names (the rest stay upgrade stubs). */
  registerPro(server: McpServer): string[];
  /** Installs Pro hooks without an MCP server (used by the CLI, e.g. `ficusroot report`). */
  installHooks(): void;
  /** For `ficusroot doctor`: how heals are approved (Pro only; throws a UserFacingError on a bad setting). */
  describeApproval?(projectDir?: string): { mode: string; source: string; meaning: string };
}

/**
 * Loads the Pro module if this is the Pro edition. In the Free edition the
 * folder does not exist at all, so this returns null.
 */
export async function loadPro(): Promise<ProModule | null> {
  // Lets tests (and support) see exactly what the Free edition does, even in a Pro build.
  if (process.env.FICUSROOT_EDITION === 'free') return null;
  const modulePath = './pro/index.js'; // a variable, so the Free build compiles without the folder
  try {
    return (await import(modulePath)) as ProModule;
  } catch (e) {
    const code = (e as NodeJS.ErrnoException).code;
    if (code === 'ERR_MODULE_NOT_FOUND' || code === 'MODULE_NOT_FOUND') return null;
    log.error('Pro module failed to load', e);
    return null;
  }
}
