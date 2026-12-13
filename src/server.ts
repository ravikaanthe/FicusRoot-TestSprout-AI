import { createRequire } from 'node:module';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { loadPro, type Edition } from './edition.js';
import { registerFreePrompts } from './free/prompts.js';
import { registerProStubs } from './free/pro-stubs.js';
import { registerFreeTools } from './free/tools.js';

const require = createRequire(import.meta.url);
export const VERSION: string = (require('../../package.json') as { version: string }).version;

const INSTRUCTIONS = `FicusRoot Test Toolkit for Playwright: tools for creating and maintaining Playwright tests.
- To create a test: explore_page → explore_flow (repeat, always sending all steps) → write_spec (propose, then apply) → run_tests, and fix until green.
- To set up a new project: scaffold_framework (propose, then apply).
- For a team report: generate_report. To run the tests in CI (GitHub Actions / Azure DevOps): setup_ci (propose, ask the user, then apply with the proposalId and approved: true).
- Locators are data: role+name > label > placeholder > testid > text. CSS and XPath are not supported on purpose.
- Tools that change files have mode "propose" (diff only) and "apply". Show the user the proposal before applying.
- Use {{env.NAME}} for passwords and secrets, never literal values. Pass projectDir to explore_flow so it reads them from the project's .env. Never ask the user to type a password into the chat.
- Browser tools only open hosts in FICUSROOT_ALLOWED_HOSTS (default localhost).`;

export async function createServer(): Promise<{ server: McpServer; edition: Edition }> {
  const server = new McpServer({ name: 'ficusroot', version: VERSION }, { instructions: INSTRUCTIONS });
  registerFreeTools(server);
  registerFreePrompts(server);
  const pro = await loadPro();
  const realProTools = pro ? pro.registerPro(server) : [];
  // Pro tools not built yet (or Free edition): keep the upgrade stub under the same name.
  registerProStubs(server, new Set(realProTools));
  return { server, edition: pro ? 'pro' : 'free' };
}
