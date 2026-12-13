# Changelog

## 0.1.0 (first release)
**Free**
- Set up a Playwright framework: config with environments, Page Objects, fixtures, a login setup with `storageState`, `.env.example`, npm scripts and a smoke test. In an existing project it adds only the missing pieces.
- Explore an app, with ranked and verified locators (role + name > label > placeholder > test id > text).
- Write tests from plain English, walked step by step in a real browser, then run them. They reuse your Page Objects and fixtures.
- Run tests with structured results and a run history.
- A Markdown team report: what changed since the last run, the failed step, results by file, the slowest tests.
- 4 Claude Code skills and 3 MCP prompts for Copilot, Cursor and other tools.
- `ficusroot doctor`, `demo` (`--v2`, `--restart`), `report`, `connect`, `update`, `uninstall`.

**Pro**
- Self-healing locators. Renamed buttons, labels and links are fixed after your yes, with a confidence per fix. **Real bugs stay red**, and every heal can be undone.
- Failure triage: "broken test or real bug?" for one failure, and a whole run grouped by root cause.
- Flaky vs broken tests across runs.
- A branded, self-contained HTML report.
- CI setup for GitHub Actions and Azure DevOps, guided one step at a time to the first green run.
- 3 more skills and 3 more MCP prompts.
- Monthly and yearly licenses, checked offline: `ficusroot activate <key>`.

**Installation**
- One double-click (`Install.cmd`) or `./install.sh`, with no admin rights. Node.js is downloaded if needed, the installed Edge or Chrome is used, and AI tools are connected with backups. Includes a practice project and a "first win" prompt.
- Claude Code gets FicusRoot as a plugin. VS Code (Copilot), Cursor, Claude Desktop and Windsurf get a safe settings merge.
- A silent install for IT teams, and a clean `ficusroot uninstall`.
