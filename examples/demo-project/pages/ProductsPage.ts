import type { Locator, Page } from '@playwright/test';

export class ProductsPage {
  readonly page: Page;
  readonly addBackpackButton: Locator;
  readonly cartCount: Locator;
  readonly cartLink: Locator;

  constructor(page: Page) {
    this.page = page;
    this.addBackpackButton = page.getByRole('button', { name: 'Add Backpack to cart' });
    this.cartCount = page.getByTestId('cart-count');
    this.cartLink = page.getByRole('link', { name: 'Cart' });
  }
}
