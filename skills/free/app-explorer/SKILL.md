---
name: app-explorer
description: Explore a running web app with FicusRoot to see what can be tested and how to find each element, without writing a test yet. Use when the user asks what they can or should test on a page or app, to map or walk through a page or user flow, to list the buttons, fields and links on a page, or for the best (most stable) locator of an element. To actually write a test, use generate-playwright-test.
---

# App Explorer (FicusRoot)

Show the user their app the way a test sees it: the elements, the best locator for each, and the flows worth testing.

## Tools
`explore_page` (one page: elements + ranked locators + accessibility snapshot) and `explore_flow` (a short sequence of steps, with a snapshot after each; pass `projectDir` when a step uses `{{env.NAME}}`). Both only read; neither writes any file.

## Workflow
1. **Start page.** `explore_page` on the URL. If it is refused, the host is not allowed: tell the user how to add it to `FICUSROOT_ALLOWED_HOSTS`.
2. **Summarise the page** in a few lines: what it is, its forms, main buttons and links. Group them ("Login form: Username, Password, Log in").
3. **Locators.** For any element the user asks about, give `best.locator` and say why it is stable (role + name beats a test id, which beats text). Mention alternatives only if the best one is weak, for example not unique.
4. **Walk a flow** when asked ("what happens after login?"): `explore_flow` with all the steps from the start, then describe each page you reach.
5. **Suggest what to test**: 3–6 short scenarios that matter to users (happy path, a validation error, an edge case), each one line. Offer to write any of them, then follow the `generate-playwright-test` skill.

## Rules
- Report what the page shows. Never invent elements or locators.
- Locators: role + name > label > placeholder > test id > text. No CSS or XPath.
- Never put a real password in a step or ask for one in chat. For pages behind a login, use a saved `storageState` (see `scaffold-framework`'s login setup), or `{{env.NAME}}` values with `projectDir` so they are read from the project's `.env`.

## Example
User: *"What can I test on http://localhost:5179?"*
→ `explore_page` → "A login page: Username and Password fields (by label) and a **Log in** button (`getByRole('button', { name: 'Log in' })`)." → `explore_flow` [fill, fill, click Log in] → "Products: 3 items, each with an Add to cart button, and a Cart link." → suggests: log in and add to cart, checkout total, wrong password shows an error, empty cart → "Want me to write any of these?"
