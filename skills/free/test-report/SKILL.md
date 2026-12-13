---
name: test-report
description: Create a report of the latest Playwright run for the team with FicusRoot: a Markdown summary to paste into Teams, Slack, GitHub, Jira or an email, or an HTML report file to share. Use when the user asks for a test report, results summary, status for a stand-up or manager, "how did the tests do", "what failed", or something to send or paste about a test run.
---

# Team test report (FicusRoot)

One report the whole team can read: what failed and where, what changed since the last run, and what to do next.

## Tool
`generate_report` (`projectDir`, `format`: `"html"` or `"markdown"`). It reads the latest saved run and never re-runs the tests. `run_tests` only if there is no run yet.

## Workflow
1. **Format.** "Paste into Teams / Slack / a ticket" → `markdown`. "A file to email or share", or not said → `html`. If `html` replies that the HTML report is not in this edition, use `markdown` and say so in one sentence.
2. Call `generate_report`. "No test results found yet" → offer `run_tests`, then try again.
3. **Answer** with the report's file path, then a short summary in this order:
   - the headline: passed / failed, pass rate, and the change since the last run
   - each failure: test name, the step where it failed, and expected vs received if there is one
   - what changed since the previous run (newly failing, fixed)
   - flaky tests, if any
4. For Markdown, offer the summary as a block the user can copy as is.

## Rules
- Report only what the results say. Don't guess causes here; if the user asks why tests failed, explain the failures (with FicusRoot Pro, triage groups them by root cause).
- Reports are already redacted. Never add passwords, tokens or `.env` values.
- Don't re-run the tests just to make a report.

## Example
User: *"Give me a report for the team chat"* → `generate_report` markdown → "Saved C:\…\ficusroot-report\summary.md. ❌ 1 of 3 tests failed · pass rate 67% (▲ 34 pts vs last run). *customer buys a backpack* failed at step 9: expected `Total: $29.99`, got `Total: $59.98`. Fixed since last run: *customer can add a backpack to the cart*. No flaky tests." + the block to paste.
