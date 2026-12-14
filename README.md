# TestSprout AI Free

**Give your AI assistant Playwright — in your own project, on your own machine.**

TestSprout AI Free is a local MCP server that gives any MCP-capable AI assistant or IDE Playwright tools: explore your app in a real browser, write tests in your project's style, run them, and report results.

By FicusRoot · https://ficusroot.us/testsprout/
TestSprout is the product; `ficusroot` is its command-line tool. This repo is the Free source (MIT).

- No AI API key of its own — your AI tool is the brain, TestSprout is the hands
- TestSprout itself sends nothing anywhere: no telemetry, no phone-home, no account (your AI tool's own provider sees what you share with it, as usual)
- Every file change is propose-then-apply — you see the diff before anything is written
- Free and open source (MIT)

## Quick start (zip — recommended today)

You need Node.js 20 or newer and Microsoft Edge or Google Chrome.

1. Download the Free zip from **https://ficusroot.us/testsprout/**
2. Unzip it
3. Windows: double-click `Install.cmd` · macOS/Linux: run `./install.sh`
4. Restart your AI tool, then paste the first prompt the installer shows you

Setup installs for your user account (no admin rights), connects the AI tools it finds (backing up their settings first), creates a practice project with a demo shop, and ends with a health check.

> npm package `ficusroot-testsprout-ai` is not published yet — use the zip above. Star/watch this repo to be told when npm goes live.

## Works with your AI tool

Any MCP-capable assistant or IDE. Examples people use: Claude Code, GitHub Copilot in VS Code (Agent mode), Cursor, Claude Desktop, Windsurf. VS Code is just one example — if your tool speaks MCP, TestSprout works with it.

## Manual MCP JSON (copy-paste)

The installer connects your AI tools for you. Prefer to do it by hand? After installing the zip above, open your tool below, copy its JSON into that tool's MCP config file, then restart the tool.

> ⚠️ **Replace `YOU` with your own Windows username** (your folder under `C:\Users\`), and keep the double backslashes. That path is where the installer puts the toolkit on Windows (`%LOCALAPPDATA%\FicusRoot\toolkit`). On macOS/Linux the installer uses a different folder: replace the whole `args` path with `"/Users/YOU/.ficusroot/toolkit/dist/src/index.js"` (macOS) or `"/home/YOU/.ficusroot/toolkit/dist/src/index.js"` (Linux) — `~` and `$HOME` do **not** expand inside JSON, so write the full path.
>
> If the config file already has other servers, add only the `"ficusroot": { … }` entry inside the existing block — don't replace the whole file.

<details>
<summary><b>Claude Code</b> — <code>.mcp.json</code> in your project root (project-scoped)</summary>

```json
{
  "mcpServers": {
    "ficusroot": {
      "command": "node",
      "args": ["C:\\Users\\YOU\\AppData\\Local\\FicusRoot\\toolkit\\dist\\src\\index.js"],
      "env": {
        "FICUSROOT_ALLOWED_HOSTS": "localhost,127.0.0.1"
      }
    }
  }
}
```

</details>

<details>
<summary><b>Cursor</b> — <code>~/.cursor/mcp.json</code> (Cursor Settings → MCP → Add new global MCP server)</summary>

```json
{
  "mcpServers": {
    "ficusroot": {
      "type": "stdio",
      "command": "node",
      "args": ["C:\\Users\\YOU\\AppData\\Local\\FicusRoot\\toolkit\\dist\\src\\index.js"],
      "env": {
        "FICUSROOT_ALLOWED_HOSTS": "localhost,127.0.0.1"
      }
    }
  }
}
```

</details>

<details>
<summary><b>VS Code + GitHub Copilot</b> — <code>mcp.json</code> (Command Palette → MCP: Open User Configuration), then use Copilot Chat in Agent mode</summary>

VS Code uses `servers` instead of `mcpServers`:

```json
{
  "servers": {
    "ficusroot": {
      "type": "stdio",
      "command": "node",
      "args": ["C:\\Users\\YOU\\AppData\\Local\\FicusRoot\\toolkit\\dist\\src\\index.js"],
      "env": {
        "FICUSROOT_ALLOWED_HOSTS": "localhost,127.0.0.1"
      }
    }
  }
}
```

</details>

<details>
<summary><b>Claude Desktop</b> — <code>%APPDATA%\Claude\claude_desktop_config.json</code> (Windows) · <code>~/Library/Application Support/Claude/claude_desktop_config.json</code> (macOS)</summary>

```json
{
  "mcpServers": {
    "ficusroot": {
      "command": "node",
      "args": ["C:\\Users\\YOU\\AppData\\Local\\FicusRoot\\toolkit\\dist\\src\\index.js"],
      "env": {
        "FICUSROOT_ALLOWED_HOSTS": "localhost,127.0.0.1"
      }
    }
  }
}
```

</details>

<details>
<summary><b>Windsurf / other MCP tools</b> — e.g. Windsurf: <code>~/.codeium/windsurf/mcp_config.json</code></summary>

Most other MCP tools use the standard `mcpServers` block:

```json
{
  "mcpServers": {
    "ficusroot": {
      "type": "stdio",
      "command": "node",
      "args": ["C:\\Users\\YOU\\AppData\\Local\\FicusRoot\\toolkit\\dist\\src\\index.js"],
      "env": {
        "FICUSROOT_ALLOWED_HOSTS": "localhost,127.0.0.1"
      }
    }
  }
}
```

</details>

Notes:
- `FICUSROOT_ALLOWED_HOSTS` is where browser tools may go. `localhost,127.0.0.1` covers local dev; add your own app's host to test it, e.g. `"localhost,app.mycompany.com"`.
- No `cmd /c` wrapper is needed on Windows — TestSprout starts with `node` directly.
- After restarting your AI tool, run `ficusroot doctor` if it doesn't see TestSprout; it reports what's wrong and the suggested fix.

## What Free does

- Explore a page or flow in a real browser and map stable locators (`getByRole` / `getByLabel` / `getByPlaceholder` / `getByTestId` / `getByText`)
- Scaffold a Playwright framework, or add only the missing pieces to an existing one
- Write specs that follow your project's style, run them, and report in Markdown
- Secrets stay out of chat: tests use `{{env.NAME}}`, values are masked in all output
- Browser tools only open `localhost` until you allow more hosts (`FICUSROOT_ALLOWED_HOSTS`)

New to this? Practice first in the free **Practice Lab**: https://ficusroot.us (lessons + practice apps tied to each topic).

## Security & privacy

- Runs locally as a stdio MCP server; TestSprout itself makes no network calls in Free
- Secret values are masked in every output; tests reference them as `{{env.NAME}}`
- Browser access is localhost-only by default; you explicitly allow other hosts (`FICUSROOT_ALLOWED_HOSTS`)
- Setup backs up AI-tool settings before connecting; `ficusroot uninstall` removes TestSprout and undoes its settings changes
- Support: support@ficusroot.us

## Why TestSprout, not just Playwright MCP?

Playwright MCP gives your AI browser control. TestSprout adds the QA workflow around it: framework scaffolding in your project's style, propose-then-apply file changes, secret masking, localhost-only browser guardrails, and Markdown test reports — set up for you in one installer.

## Commands

```bash
ficusroot setup      # install or update, connect AI tools
ficusroot doctor     # check your setup, with the suggested fix for any problem
ficusroot demo       # start the demo shop
ficusroot connect    # connect an AI tool you installed later
ficusroot update     # how to get the newest version
ficusroot uninstall  # remove TestSprout and undo its settings changes
```

## Troubleshooting

- **AI tool doesn't see TestSprout** — restart the AI tool after setup, then run `ficusroot doctor`; it reports what's wrong and the suggested fix.
- **Browser not found** — install Microsoft Edge or Google Chrome, then re-run setup.
- **Node too old** — TestSprout needs Node.js 20+. Check with `node --version`.
- **Page won't open in browser tools** — only `localhost` is allowed by default; set `FICUSROOT_ALLOWED_HOSTS` to allow your test host.
- Still stuck? Email support@ficusroot.us with your `ficusroot doctor` output.

## TestSprout AI Pro (coming soon)

Failure/flaky triage, locator healing that refuses to "fix" real bugs, branded HTML reports, and CI setup (GitHub Actions + Azure DevOps). Pro is not in this package and checkout is not open yet — join the waitlist at https://ficusroot.us/testsprout/

## License

MIT. Independent product, not affiliated with Microsoft or Playwright.
