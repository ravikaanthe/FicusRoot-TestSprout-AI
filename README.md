# TestSprout AI Free

**Your AI assistant sets up, writes and reports on Playwright tests — and never hides a real bug.**
By FicusRoot · https://ficusroot.us

TestSprout AI is a local MCP server plus skills for any MCP-capable AI tool or IDE:
Claude Code, GitHub Copilot in VS Code (Agent mode), Cursor, Claude Desktop, Windsurf.
It needs no AI API key of its own — your AI tool is the brain, TestSprout gives it
deterministic Playwright tools. Nothing leaves your machine: no telemetry, no phone-home.

## Install (recommended)

You need Node.js 20 or newer and Microsoft Edge or Google Chrome.
Paste this into a terminal (PowerShell, Terminal, or your IDE's terminal):

```bash
npx -y @ficusroot/testsprout setup
```

Setup installs TestSprout for your user account (no admin rights), connects the AI
tools it finds (backing up their settings first), creates a practice project with a
demo shop, and ends with a health check plus a first prompt to paste into your AI chat.
Restart your AI tool afterwards.

Update later with the same command. It keeps your connections, practice project,
license key and any activated Pro module.

## Install without npm (zip fallback)

Download the Free zip from https://ficusroot.us, unzip it, and double-click
`Install.cmd` (Windows) or run `./install.sh` (macOS/Linux). Same result, no npm needed.

## What Free does

- Explore a page or flow in a real browser and map stable locators
  (`getByRole` / `getByLabel` / `getByPlaceholder` / `getByTestId` / `getByText`).
- Scaffold a Playwright framework, or add only the missing pieces to an existing one.
- Write specs that follow your project's style, run them, and report in Markdown.
- Every file change is propose-then-apply: you see the diff before anything is written.
- Secrets stay out of chat: tests use `{{env.NAME}}`, values are masked in all output.
- Browser tools only open `localhost` until you allow more hosts
  (`FICUSROOT_ALLOWED_HOSTS`).

## Pro

Self-healing locators that refuse to "fix" real bugs, failure and flaky triage,
branded HTML reports, and CI setup (GitHub Actions + Azure DevOps) are part of
TestSprout AI Pro. The Pro module is not in this package; after purchase it is
downloaded as a signed module during activation. Details: https://ficusroot.us

## Commands

```bash
ficusroot setup      # install or update, connect AI tools
ficusroot doctor     # check your setup, with the exact fix for any problem
ficusroot demo       # start the demo shop
ficusroot connect    # connect an AI tool you installed later
ficusroot update     # how to get the newest version
ficusroot uninstall  # remove TestSprout and undo its settings changes
```

## License

MIT. Independent product, not affiliated with Microsoft or Playwright.
