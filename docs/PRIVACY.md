# Privacy

**FicusRoot sends no data to us or to anyone else.** There is no telemetry, no phone-home, no account and no upload. This page explains exactly what happens on your PC.

## What FicusRoot does
- **Runs locally.** FicusRoot is a program on your computer that your AI tool starts. It never calls an AI model itself and needs no AI key.
- **Opens only the websites you allow.** Its browser tools open `localhost` until you add hosts to `FICUSROOT_ALLOWED_HOSTS`. Any other address is refused.
- **Checks the license offline.** A Pro key is checked on your PC with a signature. Nothing about the check is sent anywhere.
- **Keeps its files on your PC:**
  - run history and reports in your test project (`.ficusroot/`, `ficusroot-report/`, Playwright's own `test-results/` and `playwright-report/`)
  - its own folder (`%LOCALAPPDATA%\FicusRoot` or `~/.ficusroot`)
- **Hides secrets in its output.** Passwords, tokens, cookies and `.env` values are masked in everything FicusRoot returns, including error snippets and reports. Tests read passwords from `.env` or the CI secret store, never from the test code.

## What your AI tool does
Your AI tool (Claude Code, GitHub Copilot, Cursor, …) sends your prompts **and the results of FicusRoot's tools** to its own AI provider. That includes page structures, test code and test results. That is how the AI can read and reason about them, and it happens under that tool's terms, not ours. FicusRoot keeps those results short and masks secrets before they reach your AI tool.

## When something is downloaded
- **The installer** only contacts **nodejs.org**, and only when Node.js is missing and you agree (or IT passes `-InstallNode`). It checks the download against nodejs.org's published checksum.
- **A browser** is downloaded only if neither Edge nor Chrome is installed and you agree (Playwright's own download).
- **FicusRoot itself** never updates or downloads anything. You update by downloading a new zip.

## Uninstalling
`ficusroot uninstall` removes FicusRoot, its folder and its entries in your AI tools, using the record the installer kept. See [INSTALL.md](INSTALL.md).
