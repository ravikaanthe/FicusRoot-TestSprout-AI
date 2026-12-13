import { test, expect } from '../fixtures';
import { LoginPage } from '../pages/LoginPage';
import { ProductsPage } from '../pages/ProductsPage';
import { CartPage } from '../pages/CartPage';

test('customer can add a backpack to the cart', async ({ page }) => {
  const loginPage = new LoginPage(page);
  const productsPage = new ProductsPage(page);
  const cartPage = new CartPage(page);

  await page.goto('/');
  await loginPage.username.fill('demo');
  await loginPage.password.fill('demo123');
  await loginPage.loginButton.click();
  await expect(page).toHaveURL(/\/products/);
  await productsPage.addBackpackButton.click();
  await expect(productsPage.cartCount).toHaveText('1');
  await productsPage.cartLink.click();
  await expect(page).toHaveURL(/\/cart/);
  await expect(cartPage.checkoutButton).toBeVisible();
});
