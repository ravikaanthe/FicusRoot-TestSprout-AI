import { test, expect } from '../fixtures';

test('home page loads', async ({ homePage, page }) => {
  await homePage.open();
  await expect(page).toHaveTitle(/.+/);
});
