import { test, expect } from '../fixtures';
import { LoginPage } from '../pages/LoginPage';
import { ProductsPage } from '../pages/ProductsPage';
import { CartPage } from '../pages/CartPage';
import { CheckoutPage } from '../pages/CheckoutPage';

test('customer buys a backpack', async ({ page }) => {
  const loginPage = new LoginPage(page);
  const productsPage = new ProductsPage(page);
  const cartPage = new CartPage(page);
  const checkoutPage = new CheckoutPage(page);

  await page.goto('/');
  await loginPage.username.fill('demo');
  await loginPage.password.fill('demo123');
  await loginPage.loginButton.click();
  await expect(page).toHaveURL(/\/products/);
  await productsPage.addBackpackButton.click();
  await expect(productsPage.cartCount).toHaveText('1');
  await productsPage.cartLink.click();
  await expect(cartPage.total).toHaveText('Total: $29.99');
  await cartPage.checkoutButton.click();
  await checkoutPage.firstName.fill('Ada');
  await checkoutPage.lastName.fill('Lovelace');
  await checkoutPage.postalCode.fill('10115');
  await checkoutPage.placeOrderButton.click();
  await expect(checkoutPage.thankYouHeading).toBeVisible();
});
