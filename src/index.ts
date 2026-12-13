#!/usr/bin/env node
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { log } from './core/log.js';
import { createServer, VERSION } from './server.js';

/** Entry point started by the AI client (stdio). Never write to stdout here. */
async function main(): Promise<void> {
  const { server, edition } = await createServer();
  await server.connect(new StdioServerTransport());
  log.info(`FicusRoot Test Toolkit ${VERSION} (${edition} edition) ready`);
}

main().catch((e) => {
  log.error('Server failed to start', e);
  process.exit(1);
});
