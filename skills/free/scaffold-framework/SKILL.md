---
name: scaffold-framework
description: Set up a complete Playwright test framework with FicusRoot (config with environments, Page Objects, fixtures, login setup with storageState, .env.example, npm scripts, a first smoke test), or add only the missing pieces to an existing Playwright project. Use when the user wants to start with Playwright, set up or install Playwright, create a test project or framework structure, add Page Objects or a login setup, or says they have no tests yet.
---

# Scaffold a Playwright framework (FicusRoot)

Give a team a framework that follows Playwright best practice from day one, without touching anything they already have.

## Tool
`scaffold_framework`: mode `propose` lists the files and writes nothing; mode `apply` writes them. It only **adds** missing files and never changes existing ones.

## Workflow
1. **Ask once, briefly**, what you can't tell from the code: the app URL for dev, other environments (staging…), and whether the app needs a login.
2. **Login?** Run `explore_page` on the login page to read the exact field labels and button name, and pass them as `authSetup`. The setup logs in once with credentials from `.env` and reuses the session (`storageState`).
3. `scaffold_framework` with mode `propose`. Show the new files as a short tree, plus what it skipped because it already exists.
4. **After the user agrees**, mode `apply`. Then give the next steps it returns (usually `npm install`, `npx playwright install`, copy `.env.example` to `.env`).
5. Offer to run the smoke test (`run_tests`), and then to write a first real test (see `generate-playwright-test`).

## Rules
- An existing project keeps its config, Page Objects and fixtures. Mention the skipped items and the manual suggestions it returns. Never overwrite.
- Passwords go in `.env` (never committed) and are read as `process.env`. Never put real credentials in a file or in chat.
- Only `getByRole`, `getByLabel`, `getByPlaceholder`, `getByText`, `getByTestId` in generated code. No fixed waits.

## Example
User: *"Set up Playwright for C:\work\shop-tests, the app runs on http://localhost:3000 and has a login"*
→ asks about staging → `explore_page` http://localhost:3000/login (Username, Password, "Log in") → `scaffold_framework` propose (playwright.config.ts, pages/BasePage.ts, fixtures/index.ts, tests/auth.setup.ts, tests/smoke.spec.ts, .env.example, .gitignore) → user: "go ahead" → apply → "Run npm install, then copy .env.example to .env and fill in TEST_PASSWORD." → offers to run the smoke test.
