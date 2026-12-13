import { test as base, expect } from '@playwright/test';
import { HomePage } from '../pages/HomePage';

/**
 * Page objects as fixtures: tests ask for what they need, e.g. async ({ homePage }) => { … }.
 * Add a line here for every new page object.
 */
type Pages = {
  homePage: HomePage;
};

export const test = base.extend<Pages>({
  homePage: async ({ page }, use) => {
    await use(new HomePage(page));
  },
});

export { expect };
