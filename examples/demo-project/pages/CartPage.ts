import type { Locator, Page } from '@playwright/test';

export class CartPage {
  readonly page: Page;
  readonly total: Locator;
  readonly checkoutButton: Locator;

  constructor(page: Page) {
    this.page = page;
    this.total = page.getByTestId('cart-total');
    this.checkoutButton = page.getByRole('button', { name: 'Checkout' });
  }
}
