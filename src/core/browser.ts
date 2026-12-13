import { chromium, type Browser, type BrowserContext, type Page } from '@playwright/test';
import fs from 'node:fs';
import { UserFacingError } from './errors.js';
import { log } from './log.js';

export type Channel = 'msedge' | 'chrome' | 'chromium';

/** Preference order: browsers already on the machine first, so no large download is needed. */
const ORDER: Channel[] = ['msedge', 'chrome', 'chromium'];

let cachedChannel: Channel | undefined;

export function headless(): boolean {
  return process.env.FICUSROOT_HEADED !== '1';
}

export async function launchBrowser(): Promise<{ browser: Browser; channel: Channel }> {
  const order = cachedChannel ? [cachedChannel, ...ORDER.filter((c) => c !== cachedChannel)] : ORDER;
  const errors: string[] = [];
  for (const channel of order) {
    try {
      const browser = await chromium.launch({
        headless: headless(),
        ...(channel === 'chromium' ? {} : { channel }),
      });
      cachedChannel = channel;
      return { browser, channel };
    } catch (e) {
      errors.push(`${channel}: ${(e as Error).message.split('\n')[0]}`);
    }
  }
  log.warn('No browser could be launched', errors);
  throw new UserFacingError(
    'No browser was found. FicusRoot uses Microsoft Edge or Google Chrome if installed, otherwise Playwright Chromium.',
    'Install Microsoft Edge or Google Chrome, or run: npx playwright install chromium',
  );
}

/** Which browser would be used, without the cost of launching. Used by `doctor` and the scaffold. */
export function detectInstalledChannel(): Channel | undefined {
  const candidates: Array<[Channel, string[]]> =
    process.platform === 'win32'
      ? [
          ['msedge', [`${process.env['ProgramFiles(x86)']}\\Microsoft\\Edge\\Application\\msedge.exe`, `${process.env.ProgramFiles}\\Microsoft\\Edge\\Application\\msedge.exe`]],
          ['chrome', [`${process.env.ProgramFiles}\\Google\\Chrome\\Application\\chrome.exe`, `${process.env['ProgramFiles(x86)']}\\Google\\Chrome\\Application\\chrome.exe`, `${process.env.LOCALAPPDATA}\\Google\\Chrome\\Application\\chrome.exe`]],
        ]
      : process.platform === 'darwin'
        ? [
            ['msedge', ['/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge']],
            ['chrome', ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome']],
          ]
        : [
            ['msedge', ['/usr/bin/microsoft-edge', '/opt/microsoft/msedge/msedge']],
            ['chrome', ['/usr/bin/google-chrome', '/opt/google/chrome/chrome']],
          ];
  for (const [channel, paths] of candidates) {
    if (paths.some((p) => p && !p.includes('undefined') && fs.existsSync(p))) return channel;
  }
  return undefined;
}

/**
 * Opens a fresh browser + page, runs `fn`, and always cleans up.
 * Every tool call gets its own isolated browser: nothing leaks between calls.
 */
export async function withPage<T>(
  opts: { storageState?: string },
  fn: (page: Page, ctx: BrowserContext, channel: Channel) => Promise<T>,
): Promise<T> {
  if (opts.storageState && !fs.existsSync(opts.storageState)) {
    throw new UserFacingError(
      `The login state file "${opts.storageState}" does not exist.`,
      'Run your auth setup first (e.g. npx playwright test --project=setup), or leave storageState empty.',
    );
  }
  const { browser, channel } = await launchBrowser();
  try {
    const ctx = await browser.newContext(opts.storageState ? { storageState: opts.storageState } : {});
    const page = await ctx.newPage();
    page.setDefaultTimeout(10_000);
    page.setDefaultNavigationTimeout(30_000);
    return await fn(page, ctx, channel);
  } finally {
    await browser.close().catch(() => undefined);
  }
}
