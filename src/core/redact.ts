/**
 * Removes secrets from any text before it leaves a tool: tokens, cookies,
 * passwords, API keys and private keys. Errs on the side of hiding too much.
 */
const RULES: Array<[RegExp, string]> = [
  // Private keys
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g, '[REDACTED PRIVATE KEY]'],
  // Bearer / Basic auth
  [/\b(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]{8,}/gi, '$1 [REDACTED]'],
  // JWTs
  [/\beyJ[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}\b/g, '[REDACTED JWT]'],
  // Cookie / Set-Cookie headers
  [/\b(set-cookie|cookie)\s*:\s*[^\n]+/gi, '$1: [REDACTED]'],
  // key=value / key: value / "key": "value" for sensitive names
  [
    /(["']?\b(?:password|passwd|pwd|secret|token|api[_-]?key|access[_-]?key|client[_-]?secret|auth|session(?:id)?|license[_-]?key)\b["']?\s*[:=]\s*)(["']?)[^\s"',;&}]+\2/gi,
    '$1$2[REDACTED]$2',
  ],
  // A literal typed into a password-like field in test code, e.g. in Playwright's code snippet next to an error:
  //   await loginPage.password.fill('demo123')   /   page.getByLabel('Password').fill("s3cret")
  [
    /((?:pass(?:word)?|passwd|pwd|secret|token|otp|pin|cvv|cvc)\w*\b[^\n]{0,80}?\.(?:fill|type|pressSequentially)\(\s*)(['"`])(?:(?!\2)[^\n\\]|\\.)+\2/gi,
    '$1$2•••$2',
  ],
  // Common provider key shapes
  [/\b(sk|pk|rk)_(live|test)_[A-Za-z0-9]{10,}\b/g, '[REDACTED KEY]'],
  [/\bgh[pousr]_[A-Za-z0-9]{20,}\b/g, '[REDACTED KEY]'],
  [/\bAKIA[0-9A-Z]{16}\b/g, '[REDACTED KEY]'],
];

export function redact(text: string): string {
  let out = text;
  for (const [re, rep] of RULES) out = out.replace(re, rep);
  return out;
}

/** Strips terminal colour codes from Playwright output. */
export function stripAnsi(text: string): string {
  // eslint-disable-next-line no-control-regex
  return text.replace(/\u001b\[[0-9;]*[A-Za-z]/g, '');
}
