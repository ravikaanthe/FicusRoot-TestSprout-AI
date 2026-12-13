/**
 * stderr-only logger. stdout is reserved for the MCP protocol: writing
 * anything else there corrupts the connection with the AI client.
 */
type Level = 'debug' | 'info' | 'warn' | 'error';

const order: Record<Level, number> = { debug: 10, info: 20, warn: 30, error: 40 };
const threshold = order[(process.env.FICUSROOT_LOG_LEVEL as Level) ?? 'info'] ?? order.info;

function write(level: Level, msg: string, extra?: unknown): void {
  if (order[level] < threshold) return;
  const line = `[ficusroot] ${level.toUpperCase()} ${msg}`;
  process.stderr.write(extra === undefined ? `${line}\n` : `${line} ${safeJson(extra)}\n`);
}

function safeJson(v: unknown): string {
  try {
    return v instanceof Error ? v.message : JSON.stringify(v);
  } catch {
    return String(v);
  }
}

export const log = {
  debug: (m: string, e?: unknown) => write('debug', m, e),
  info: (m: string, e?: unknown) => write('info', m, e),
  warn: (m: string, e?: unknown) => write('warn', m, e),
  error: (m: string, e?: unknown) => write('error', m, e),
};
