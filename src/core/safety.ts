import { UserFacingError } from './errors.js';

const DEFAULT_HOSTS = ['localhost', '127.0.0.1', '[::1]'];

/** Hosts the browser tools may visit. Set FICUSROOT_ALLOWED_HOSTS="app.example.com,*.staging.example.com". */
export function allowedHosts(env: NodeJS.ProcessEnv = process.env): string[] {
  const extra = (env.FICUSROOT_ALLOWED_HOSTS ?? '')
    .split(',')
    .map((h) => h.trim().toLowerCase())
    .filter(Boolean);
  return [...DEFAULT_HOSTS, ...extra];
}

export function isHostAllowed(host: string, hosts: string[] = allowedHosts()): boolean {
  const h = host.toLowerCase();
  return hosts.some((pattern) => {
    if (pattern === '*') return true;
    if (pattern.startsWith('*.')) {
      const base = pattern.slice(2);
      return h === base || h.endsWith(`.${base}`);
    }
    return h === pattern;
  });
}

/** Throws a friendly error if the URL is not http(s) or not on the allowlist. */
export function assertUrlAllowed(rawUrl: string, env: NodeJS.ProcessEnv = process.env): URL {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    throw new UserFacingError(`"${rawUrl}" is not a valid URL.`, 'Use a full address such as http://localhost:5179/.');
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new UserFacingError(`Only http and https addresses are supported (got "${url.protocol}").`);
  }
  const hosts = allowedHosts(env);
  if (!isHostAllowed(url.hostname, hosts)) {
    throw new UserFacingError(
      `For safety, FicusRoot only opens websites you have allowed. "${url.hostname}" is not on the list (${hosts.join(', ')}).`,
      `Set the environment variable FICUSROOT_ALLOWED_HOSTS to include it, e.g. FICUSROOT_ALLOWED_HOSTS=${url.hostname} ` +
        `(comma-separated, "*.example.com" allowed), then restart your AI tool.`,
    );
  }
  return url;
}
