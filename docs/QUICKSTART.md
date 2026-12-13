# FicusRoot Quickstart: your first win in 5 minutes

Install TestSprout first: paste `npx -y @ficusroot/testsprout setup` into a terminal, or use the zip download (see [INSTALL.md](INSTALL.md)). The installer creates a ready practice project, **`FicusRoot-Practice`** in your user folder, and connects your AI tool.

Works the same in **Claude Code**, **GitHub Copilot** (VS Code, Agent mode) and **Cursor**.
- **Claude Code:** just type the sentences below. FicusRoot's skills pick the right workflow.
- **Copilot and Cursor:** type **/** in the chat and pick a **FicusRoot** prompt (for example `explore-and-create-test`), then fill in its fields. Plain sentences work too.

Below, `C:\Users\you\FicusRoot-Practice` stands for your practice project. On macOS/Linux it's `~/FicusRoot-Practice`.

## 1. Start the demo shop
A tiny shop to practise on: login, products, cart, checkout. Leave this window open.
```
ficusroot demo
```
Open http://localhost:5179: you see the shop with **demo v1** at the bottom right.

## 2. Create a test
| Claude Code | Copilot / Cursor |
|---|---|
| "Use FicusRoot to write a test that logs in as demo / demo123 and adds a backpack to the cart on http://localhost:5179. My test project is C:\Users\you\FicusRoot-Practice" | Prompt **explore-and-create-test**. url: `http://localhost:5179/`, scenario: `log in as demo / demo123 and add a backpack to the cart`, projectDir: `C:\Users\you\FicusRoot-Practice` |

FicusRoot opens the shop, finds the real buttons and fields, shows you the new test, writes it and runs it.
✅ **The new test passes**, and it only uses stable locators such as `getByRole('button', { name: 'Log in' })`.

## 3. A new release breaks the tests (Pro)
Start the "new release" of the shop. `--restart` stops the running v1 first:
```
ficusroot demo --v2 --restart
```
| Claude Code | Copilot / Cursor |
|---|---|
| "Fix my broken tests in C:\Users\you\FicusRoot-Practice." | Prompt **heal-broken-tests**. projectDir: `C:\Users\you\FicusRoot-Practice` |

FicusRoot shows each renamed button (`Log in` → `Sign in`, …) and asks **"Do you want me to apply these fixes?"**. Say yes.
✅ The renamed buttons are fixed. One test **stays red on purpose**: the cart total is wrong in v2. That's a real bug, and FicusRoot never "fixes" a test to hide one.

## 4. Tell the team
| Claude Code | Copilot / Cursor |
|---|---|
| "Give me a test report for the team." | Prompt **team-report**. projectDir: `C:\Users\you\FicusRoot-Practice` |

✅ You get a report file and a five-line summary to paste into Teams or Slack.

## 5. Run it on every push (Pro)
| Claude Code | Copilot / Cursor |
|---|---|
| "Run my tests in GitHub Actions and Azure DevOps." | Prompt **setup-ci**. projectDir: your project |

✅ FicusRoot shows the pipeline files, asks first, then guides you one step at a time to the first green run.

## Your own app needs a login?
See [Where to keep your app's username and password](CREDENTIALS.md): on your PC, in GitHub Actions and in Azure DevOps.

## Something not working?
Run `ficusroot doctor`. It checks Node.js, the browser, your AI tool connections, the license and the demo shop, and tells you the exact fix. See also the [top 10 problems](INSTALL.md#top-10-problems-and-the-exact-fix).
