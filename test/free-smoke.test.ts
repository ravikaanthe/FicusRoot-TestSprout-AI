/** Free-edition smoke test for the public repo: the server starts, Free tools exist, Pro tools are upgrade stubs. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

test('no Pro code in the free tree', () => {
  assert.ok(!fs.existsSync(path.join(ROOT, 'src', 'pro')));
  assert.ok(!fs.existsSync(path.join(ROOT, 'skills', 'pro')));
});

test('server lists Free tools and Pro upgrade stubs', async () => {
  const client = new Client({ name: 'free-smoke', version: '1.0.0' });
  await client.connect(new StdioClientTransport({ command: process.execPath, args: [path.join(ROOT, 'dist', 'src', 'index.js')], stderr: 'pipe' }));
  try {
    const tools = (await client.listTools()).tools.map((t) => t.name);
    for (const t of ['explore_page', 'write_spec', 'run_tests', 'propose_heal', 'setup_ci']) assert.ok(tools.includes(t), t);
    const r = (await client.callTool({ name: 'propose_heal', arguments: {} })) as { content: Array<{ text: string }> };
    assert.match(r.content[0]!.text, /part of FicusRoot Pro/);
  } finally {
    await client.close();
  }
});
