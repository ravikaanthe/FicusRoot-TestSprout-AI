import type { Page } from '@playwright/test';

/** Shared helpers for every page object. Keep locators in the page classes, not here. */
export abstract class BasePage {
  constructor(readonly page: Page) {}

  /** Path of this page relative to baseURL, e.g. '/login'. */
  abstract readonly path: string;

  async open(): Promise<void> {
    await this.page.goto(this.path);
  }
}
