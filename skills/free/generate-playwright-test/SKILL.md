---
name: generate-playwright-test
description: Write a new Playwright test (or several) that passes, using FicusRoot to verify every locator on the live app first. Use when the user asks to write, create, generate, add or automate a test or E2E test for a page or user flow ("write a test that logs in and adds a backpack to the cart"), or to turn manual test cases, acceptance criteria, a user story, Gherkin steps or a recorded script into Playwright tests.
---

# Generate a Playwright test (FicusRoot)

Turn a scenario into a **passing** test whose locators were checked on the real page, never guessed.

## Tools
`explore_page`, `explore_flow`, `write_spec`, `run_tests` (FicusRoot MCP server). `scaffold_framework` if there is no Playwright project yet.

## Workflow
1. **Find the project**: the folder with `playwright.config.*`. None? Offer to set one up first (see the `scaffold-framework` skill).
2. **One test per scenario.** Several test cases or acceptance criteria? List them back as short test names and confirm, then do steps 3–6 for each one.
3. **Look before you write.** `explore_page` on the start URL. Use each element's `best.locator`. Never invent a locator, never use CSS or XPath.
4. **Walk the flow one page at a time** with `explore_flow`, always sending all the steps from the start. When it says `Stopped at step N`, read the snapshot it returns and pick the locator from there.
5. **Prove the outcome.** End with assertions that would fail if the feature broke: `expectText` on a total or a message, `expectVisible` on a confirmation, `expectUrl`. "The page loaded" is not a test.
6. **Write, then run.** `write_spec` with mode `propose` and show the diff in a few lines; then mode `apply`. If the project has `pages/`, set `pageObject` and a camelCase `element` on each step. Then `run_tests` on the new spec. If it fails, read the error, fix the steps and run again (at most 3 times).
7. **Report**: file path, what it covers, result. For several tests, a table: test case → spec file → passed/failed.

## Rules
- Locators: role + name > label > placeholder > test id > text. Two matches? Choose a more specific locator, not `nth`.
- No fixed waits. Playwright waits on its own, and assertions retry.
- Counts, totals and other short values: `expectText` with `exact: true`, so "1" doesn't also pass for "10".
- Passwords and tokens: `{{env.NAME}}`, never real values in a test (demo credentials such as `demo/demo123` are fine). Pass `projectDir` to `explore_flow`: it reads the values from the project's `.env`. A value is missing? Ask the user to add the line to `.env` themselves, never to paste it into the chat.
- Only `localhost` is allowed by default. If a site is refused, tell the user how to add it to `FICUSROOT_ALLOWED_HOSTS`.
- Existing Page Objects are never rewritten. `write_spec` reuses an element they already have (even under another name) and adds a TODO for missing ones: mention it.
- A manual step you can't map to the app (for example "check the email") becomes a TODO comment in the test, not a guess.

## Example
User: *"Write a test that logs in and adds a backpack to the cart on http://localhost:5179"*
→ `explore_page` (login form) → `explore_flow` [goto, fill Username, fill Password, click "Log in", expectUrl /products] → snapshot shows "Add Backpack to cart" → add the click + `expectText` cart count "1" with `exact: true` → `write_spec` propose, show diff, apply → `run_tests` → "tests/add-backpack-to-cart.spec.ts passed".
