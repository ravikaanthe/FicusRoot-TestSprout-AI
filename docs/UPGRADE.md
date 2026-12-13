# Upgrading and renewing

## From Free to Pro
Follow the activation steps in your purchase email. Activation downloads the
signed Pro module for this PC, verifies it, and installs it into your existing
Free install. Your AI tool connections, practice project and settings stay as
they are. It only asks for your license key. Then restart your AI tool.

**By hand:** if the Pro module is already installed, run:
```
ficusroot activate FR1-…your key…
```
Then restart your AI tool. Nothing in the AI tools' settings changes: the server name `ficusroot` is the same in Free and Pro.

## Renewing your license
`ficusroot doctor` shows until when your license is valid. Pro tools remind you shortly before the end (30 days ahead on a yearly plan, 7 days on a monthly plan). After the end date, Pro keeps working for a grace period (14 days yearly, 7 days monthly). Then only the Pro tools stop; the Free features keep working.

When you renew, you get a new key:
```
ficusroot activate FR1-…your new key…
```
- **Monthly plan:** a new key arrives for each month you pay. Activating it takes a few seconds.
- **Yearly plan:** one key per year, at a lower price than 12 months.
- An old or mistyped key never replaces a working one: `activate` only saves a key that is valid.

## Updating to a newer version
TestSprout never downloads anything by itself. To update, paste
`npx -y @ficusroot/testsprout setup` into a terminal — or, without npm, download
the newest zip from https://ficusroot.us and run its installer. Either way it
updates in place and keeps your connections, practice project, license key and
activated Pro module. `ficusroot update` shows the version you have.
