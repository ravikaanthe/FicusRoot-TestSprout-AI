# Playwright tests

Set up with FicusRoot Test Toolkit for Playwright.

## Run
```powershell
npm install
npx playwright test            # all tests (environment: dev)
npx playwright test --headed   # watch the browser
npx playwright show-report     # open the last HTML report
```

Choose an environment: `$env:TEST_ENV="staging"; npx playwright test` (PowerShell) or `TEST_ENV=staging npx playwright test` (macOS/Linux).
Available: dev. They are defined at the top of `playwright.config.ts`.

## Structure
- `pages/`: page objects (one class per page, locators live here)
- `fixtures/`: gives tests their page objects, e.g. `async ({ homePage }) => …`
- `tests/`: the tests

## Rules
Use `getByRole`, `getByLabel`, `getByPlaceholder`, `getByText` or `getByTestId`. Never use long CSS chains, XPath or fixed waits.
