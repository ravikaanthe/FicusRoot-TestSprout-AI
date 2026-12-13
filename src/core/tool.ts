import { UserFacingError } from './errors.js';
import { log } from './log.js';
import { redact } from './redact.js';

export interface ToolResult {
  [key: string]: unknown;
  content: { type: 'text'; text: string }[];
  isError?: boolean;
}

/**
 * A tool reply: a short human summary first, then the structured data as JSON.
 * Plain text works in every MCP client, so we don't depend on newer result fields.
 */
export function reply(summary: string, data?: unknown): ToolResult {
  const text = data === undefined ? summary : `${summary}\n\n\`\`\`json\n${JSON.stringify(data, null, 2)}\n\`\`\``;
  return { content: [{ type: 'text', text }] };
}

/** Runs a tool body and turns any failure into a friendly, redacted message (never a stack trace). */
export async function guarded(name: string, body: () => Promise<ToolResult>): Promise<ToolResult> {
  try {
    return await body();
  } catch (e) {
    if (e instanceof UserFacingError) {
      return { content: [{ type: 'text', text: e.toText() }], isError: true };
    }
    log.error(`${name} failed`, e);
    const msg = redact(((e as Error)?.message ?? String(e)).split('\n').slice(0, 6).join('\n'));
    return {
      content: [{ type: 'text', text: `${name} could not finish: ${msg}\n\nIf this keeps happening, run "ficusroot doctor" in a terminal.` }],
      isError: true,
    };
  }
}
