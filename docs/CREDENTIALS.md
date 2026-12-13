# Where to keep your app's username and password

Your tests need to log in to your app. Keep the login **outside your code** and **outside the chat**: the tests refer to it by name (`TEST_USERNAME`, `TEST_PASSWORD`), and each place that runs them supplies the values.

| Where the tests run | Where the values go |
|---|---|
| Your PC | the `.env` file in your test project |
| GitHub Actions | repository secrets |
| Azure DevOps | secret pipeline variables |

## Before you start
- Use a **test account** made for automation, never your own or a customer's. Give it only the access the tests need.
- **Never type a password into the AI chat.** You add it to the files and settings below yourself.

## 1. On your PC: `.env`

1. In your test project folder, copy the example file:
   ```powershell
   Copy-Item .env.example .env
   ```
   Do this only if you have no `.env` yet, because it replaces the file. No `.env.example` either? Create `.env` in a text editor.
2. Open `.env` and fill in the two lines:
   ```
   TEST_USERNAME=qa.automation@example.com
   TEST_PASSWORD="your test password"
   ```
   Keep the quotes if the password contains spaces or `#`.
3. Check that `.gitignore` has a line with `.env`. Projects set up by FicusRoot have it. Run `git status`: `.env` must not be listed.
4. In `.env.example`, list the names **without values**, and commit it. Your teammates and CI setup read it to see what is needed.
   ```
   TEST_USERNAME=
   TEST_PASSWORD=
   ```

### How the tests read it
Projects set up by FicusRoot load `.env` in `playwright.config.ts` (Node.js 20.12 or newer). In your own project, add this near the top of the config:

```ts
import fs from 'node:fs';
if (fs.existsSync('.env')) process.loadEnvFile('.env');
```

and use the names in your tests:

```ts
await page.getByLabel('Username').fill(process.env.TEST_USERNAME ?? '');
await page.getByLabel('Password').fill(process.env.TEST_PASSWORD ?? '');
```

### Log in once for all tests (recommended)
Ask: *"Set up a Playwright framework with a login setup."* FicusRoot adds `tests/auth.setup.ts`, which logs in once with the values from `.env` and saves the session in `.auth/user.json`. That file works like a password: never commit or share it.

If your project already has a `playwright.config.ts`, FicusRoot does not change it. Follow its suggestion to add the login setup to your config.

## 2. While the AI explores your app

When the AI writes a test, it uses the names, not the values: `{{env.TEST_PASSWORD}}`. FicusRoot reads the value from the `.env` file of your test project (a variable already set on your PC wins), types it into the page and hides passwords as `•••` in what it sends back to the AI. The test it writes contains `process.env.TEST_PASSWORD`.

You can ask like this:

> Write a test that logs in with TEST_USERNAME and TEST_PASSWORD from my .env and checks the dashboard. My tests are in C:\Work\shop-tests.

FicusRoot only opens `localhost` unless you allow your app's address in `FICUSROOT_ALLOWED_HOSTS`.

## 3. GitHub Actions
1. Open your repository on github.com.
2. **Settings → Secrets and variables → Actions → New repository secret**.
3. Name `TEST_USERNAME`, paste the username, **Add secret**. Do the same for `TEST_PASSWORD`.
4. The workflow must pass them to the test step. FicusRoot's CI setup (Pro) writes these lines for you:
   ```yaml
   env:
     TEST_USERNAME: ${{ secrets.TEST_USERNAME }}
     TEST_PASSWORD: ${{ secrets.TEST_PASSWORD }}
   ```

GitHub shows `***` wherever a secret's value appears in a log. A short username such as `demo` also hides that word elsewhere.

Pull requests from forks don't receive your secrets, so login tests fail there.

## 4. Azure DevOps
1. Open your pipeline, then **Edit → Variables → New variable**.
2. Name `TEST_USERNAME`, paste the value, tick **Keep this value secret**. Do the same for `TEST_PASSWORD`, then save.
3. Secret variables reach the tests only when the step maps them. FicusRoot's CI setup (Pro) writes these lines for you:
   ```yaml
   env:
     TEST_USERNAME: $(TEST_USERNAME)
     TEST_PASSWORD: $(TEST_PASSWORD)
   ```

## 5. Reports and traces can show the password

FicusRoot hides passwords in its own reports. **Playwright's files are different:** traces, the Playwright HTML report and `error-context.md` can contain what was typed into a field. The CI pipelines keep these files as downloads.

- Treat downloaded artifacts and traces as confidential. Check them before you send them to anyone.
- Keep the repository private, so that only people who may use the test account can reach the artifacts.
- If a password was exposed or committed to Git, **change it**. Deleting it from the file does not remove it from Git history.

## If something fails

| What you see | What to do |
|---|---|
| `{{env.TEST_PASSWORD}} has no value` | Add the line to `.env` in your test project, and tell the AI which folder that is. |
| `Set TEST_USERNAME and TEST_PASSWORD in .env` on your PC | Fill in both lines in `.env`. |
| The same message in CI | Add both secrets (section 3 or 4) and check the workflow passes them, then run again. |
| Azure types the text `$(TEST_PASSWORD)` | The pipeline variable does not exist. Add it with exactly that name. |
| The app says the login is wrong | Check the account and password, and that `TEST_ENV` / `BASE_URL` point to the environment the account belongs to. |
