# Connecting FicusRoot to your AI tool (manual setup)

> The installer does this for you (`Install.cmd` / `install.sh`), and `ficusroot connect` does it again later. Use these steps only if you want to set things up by hand. After an install, FicusRoot is in `%LOCALAPPDATA%\FicusRoot\toolkit` (Windows) or `~/.ficusroot/toolkit` (macOS/Linux).

FicusRoot runs as a local MCP server: `node <install folder>/dist/src/index.js`.
We start it with `node` directly, so **no `cmd /c` wrapper is needed on Windows** (that is only required for `npx`).
Replace the path with your install folder. In JSON, Windows paths need double backslashes (`C:\\Users\\...`).

## Claude Code as a plugin (skills + tools in one step)
After running the installer once, its local plugin marketplace is in `%LOCALAPPDATA%\FicusRoot\claude-plugin`:
```powershell
claude.cmd plugin marketplace add "$env:LOCALAPPDATA\FicusRoot\claude-plugin"
claude.cmd plugin install ficusroot@ficusroot --scope user
```
Remove it with `claude.cmd plugin uninstall ficusroot@ficusroot` (or `ficusroot uninstall`).

## Claude Code (one command, without the plugin)
```powershell
claude.cmd mcp add --scope user ficusroot -- node "C:\path\to\ficusroot-toolkit\dist\src\index.js"
```
Use `claude.cmd` in PowerShell: plain `claude` is a PowerShell script there, and PowerShell drops the `--`, so nothing gets added. Check with `claude.cmd mcp get ficusroot`. It should say "Connected".
macOS/Linux:
```bash
claude mcp add --scope user ficusroot -- node "$HOME/.ficusroot/toolkit/dist/src/index.js"
```
Or, for one project only, put [`claude-code.mcp.json`](claude-code.mcp.json) in the project root as `.mcp.json`.

## VS Code + GitHub Copilot (agent mode)
Easiest: Command Palette (**Ctrl+Shift+P**) → **MCP: Add Server…** → **Command (stdio)** → enter
`node "C:\path\to\ficusroot-toolkit\dist\src\index.js"` → name it `ficusroot` → **Global**.

Or by hand: Command Palette → **MCP: Open User Configuration**, then add the server under the top-level key the file already uses:
- `servers` (VS Code's `mcp.json`): see [`vscode.mcp.json`](vscode.mcp.json)
- `mcpServers` (Copilot's `~/.copilot/mcp-config.json`, newer VS Code): see [`cursor.mcp.json`](cursor.mcp.json), same content

Then in Copilot Chat choose **Agent** mode. FicusRoot's workflows are under **/** (look for `ficusroot`): `explore-and-create-test`, `heal-broken-tests`, `team-report`, `setup-ci`… Plain requests work too.

## Cursor
**Cursor Settings → MCP → Add new global MCP server** opens `%USERPROFILE%\.cursor\mcp.json` (Windows) or `~/.cursor/mcp.json`. Paste [`cursor.mcp.json`](cursor.mcp.json) with your path. FicusRoot's workflows are under **/** in the Agent chat.

## Claude Desktop
`%APPDATA%\Claude\claude_desktop_config.json`. Use the same content as `claude-code.mcp.json`.

## Allowing your own app
By default FicusRoot only opens `localhost`. To test your company app, add its host:
```json
"env": { "FICUSROOT_ALLOWED_HOSTS": "localhost,app.mycompany.com,*.staging.mycompany.com" }
```
Restart the AI tool afterwards, then check with `ficusroot doctor`.
