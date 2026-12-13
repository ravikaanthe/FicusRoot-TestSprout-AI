# Installing FicusRoot

FicusRoot installs for your own user account: **no admin rights**, no manual JSON editing and no environment variables to set by hand. The installer connects your AI tools for you and backs up their settings first.

## Free: two ways to install

### Way 1 (recommended): one command

You need Node.js 20 or newer. Paste this into a terminal (PowerShell, Terminal,
or your IDE's terminal) and press Enter:

```
npx -y @ficusroot/testsprout setup
```

Setup installs TestSprout AI Free for your user account, connects the AI tools it
finds (backing up their settings first), creates the practice project, and ends
with a health check and a first prompt to paste into your AI chat. Restart your
AI tool afterwards. Update later with the same command.

### Way 2 (no npm): the zip download

**Windows**
0. Before unzipping: right-click the downloaded zip → **Properties** → tick **Unblock** → **OK**. Windows then lets the installer run.
1. Unzip it: right-click → **Extract All**.
2. Double-click **`Install.cmd`** in the unzipped folder. If Windows shows "Windows protected your PC", click **More info** → **Run anyway**.
3. Restart your AI tool and paste the **"first win"** prompt the installer shows.

**macOS / Linux:** in a terminal, in the unzipped folder, run `./install.sh`. Then restart your AI tool and paste the first-win prompt.

## Pro: activate, don't reinstall

Install Free first (either way above), then follow the activation steps in your
purchase email. Activation downloads the signed Pro module for this PC, checks it,
and asks for your license key (it starts with `FR1-`). Your settings, AI tool
connections and practice project stay as they are. Restart your AI tool afterwards.

- The Pro module is never in the public npm package, GitHub repo or Free zip.
- `ficusroot doctor` shows who the license is for and until when.

## What you need
- **Windows 10/11, macOS or Linux** (x64 or arm64).
- **An AI tool that supports MCP.** You pay for it separately; FicusRoot needs no AI key of its own. Supported: **Claude Code**, **GitHub Copilot in VS Code** (Agent mode), **Cursor**, **Claude Desktop** and **Windsurf**.
- **Node.js 20 or newer.** If it's missing, the installer offers to download the official Node.js LTS from nodejs.org into your FicusRoot folder. It checks the download against nodejs.org's checksum, and no admin rights are needed.
- **Microsoft Edge or Google Chrome.** FicusRoot uses the browser you already have. If there is neither, the installer offers to download Playwright's Chromium (about 150 MB).

## What the installer changes
| What | Where |
|---|---|
| FicusRoot itself | Windows `%LOCALAPPDATA%\FicusRoot\toolkit`, macOS/Linux `~/.ficusroot/toolkit` |
| The `ficusroot` command | `…\FicusRoot\bin`, added to your user PATH (new terminals see it) |
| Node.js (only if it downloaded it) | `…\FicusRoot\node` |
| Pro license key | `…\FicusRoot\license.key` |
| Your AI tools | Claude Code as a plugin (skills + tools); VS Code, Cursor, Claude Desktop and Windsurf get a `ficusroot` entry in their MCP settings. Every file is backed up to `…\FicusRoot\backups` first, and other servers are never touched. |
| A practice project | `%USERPROFILE%\FicusRoot-Practice` (`~/FicusRoot-Practice`): a ready Playwright project for the demo shop, with no `npm install` needed |
| A record of every change | `…\FicusRoot\install.json`, which `ficusroot uninstall` uses to undo exactly these changes |

You can delete the download folder after installing.

## Connecting an AI tool by hand
The installer does this for you. Run `ficusroot connect` after installing another AI tool later. To do it yourself:
- **Claude Code** (after running the installer once):
  ```
  claude plugin marketplace add "%LOCALAPPDATA%\FicusRoot\claude-plugin"
  claude plugin install ficusroot@ficusroot --scope user
  ```
  Without plugins: `claude mcp add --scope user ficusroot -- node "%LOCALAPPDATA%\FicusRoot\toolkit\dist\src\index.js"` (in PowerShell, type `claude.cmd`).
- **VS Code (Copilot), Cursor, Claude Desktop, Windsurf:** see [`examples/mcp-config/README.md`](../examples/mcp-config/README.md). It has ready-made files; replace the path with your FicusRoot folder.

## For IT teams: silent install
```
Install.cmd -Silent -LicenseKey FR1-… -Clients claude,vscode -InstallNode
./install.sh --silent --license-key FR1-… --clients claude,vscode --install-node
```
| Option | Meaning |
|---|---|
| `-Silent` / `--silent` | Ask nothing and don't start the demo shop |
| `-LicenseKey` / `--license-key` | The Pro key. Alternatively set `FICUSROOT_LICENSE_KEY` for the user; it is used first. |
| `-Clients` / `--clients` | `all` (default: every detected tool), `none`, or a list: `claude`, `vscode`, `cursor`, `claude-desktop`, `windsurf` |
| `-InstallNode` / `--install-node` | Download Node.js LTS if it's missing (otherwise the silent install stops with exit code 2) |
| `-InstallBrowser` / `--install-browser` | Download Playwright's Chromium if Edge and Chrome are both missing |

**Exit codes:** `0` done · `1` a problem (see the output) · `2` Node.js is missing · `3` the license key is not valid.

**Company policies to check:**
- **GitHub Copilot:** the policy "MCP servers in Copilot" must be on. If your enterprise uses an MCP allowlist (`allowedMcpServers` in managed settings), allow the server named `ficusroot` (command: `node`, argument: the path to `FicusRoot\toolkit\dist\src\index.js`).
- **Websites:** FicusRoot only opens `localhost` until you allow more. Set `FICUSROOT_ALLOWED_HOSTS` (for example `localhost,app.mycompany.com,*.staging.mycompany.com`) in the AI tool's MCP settings, under `env`.
- **Network:** FicusRoot sends nothing anywhere (see [PRIVACY.md](PRIVACY.md)). The installer only contacts nodejs.org when it has to download Node.js, and only with consent (or `-InstallNode`).

## Uninstalling
```
ficusroot uninstall
```
It removes FicusRoot from every AI tool it connected and from your PATH, then deletes its folder. A settings file you haven't changed since the install is restored exactly from the backup; otherwise only the `ficusroot` entry is removed, and your later changes stay. It asks before deleting your practice project and your license key. For silent use: `ficusroot uninstall --silent --remove-license --remove-practice` (or `--keep-license`, `--keep-practice`).

## Top 10 problems (and the exact fix)
| # | What you see | Fix |
|---|---|---|
| 1 | "Windows protected your PC", or Install.cmd closes or is blocked | Click **More info** → **Run anyway**. If Smart App Control blocks it: delete the unzipped folder, right-click the zip → **Properties** → **Unblock** → **OK**, and unzip again. |
| 2 | `ficusroot` is not recognized | Open a **new** terminal (open ones don't see the new PATH). Or use the full path: `%LOCALAPPDATA%\FicusRoot\bin\ficusroot.cmd`. |
| 3 | Node.js could not be downloaded | A proxy or firewall is blocking nodejs.org. Install Node.js LTS from https://nodejs.org (or your company's software center), then run Install.cmd again. |
| 4 | The AI tool doesn't show FicusRoot's tools | Restart the AI tool completely. Then run `ficusroot doctor`, and `ficusroot connect` if a tool shows as not connected. In Copilot, use **Agent** mode. |
| 5 | "not connected … has comments or is not plain JSON" | FicusRoot doesn't rewrite settings files with comments. Paste the snippet the installer printed into that file yourself, or remove the comments and run `ficusroot connect`. |
| 6 | Copilot at work never lists FicusRoot | Your company restricts MCP servers. Ask IT to allow `ficusroot` (see "Company policies" above). |
| 7 | A Pro tool says "part of FicusRoot Pro" or "no license key" | Run `ficusroot activate <your key>` and restart the AI tool. If `FICUSROOT_LICENSE_KEY` is set, it is used first: remove or update it. |
| 8 | "Your license ends on …" or "ended on …" | Renew at https://ficusroot.us and run `ficusroot activate <your new key>`. Monthly plans get a new key every month. Free features always keep working. |
| 9 | "This website is not allowed" | Add the host to `FICUSROOT_ALLOWED_HOSTS` in the AI tool's MCP settings (`env`), then restart the AI tool. |
| 10 | Tests can't start a browser | Install Microsoft Edge or Google Chrome, or run `npx playwright install chromium` in your test project. `ficusroot doctor --deep` tests it. |

**Still stuck?** Run `ficusroot doctor` and send its output (it contains no passwords or keys) to support via https://ficusroot.us.
