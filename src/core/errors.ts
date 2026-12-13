/**
 * An error meant for the end user: plain English, with the exact fix.
 * Tools turn these into a friendly tool result instead of a stack trace.
 */
export class UserFacingError extends Error {
  constructor(
    message: string,
    readonly fix?: string,
  ) {
    super(message);
    this.name = 'UserFacingError';
  }

  toText(): string {
    return this.fix ? `${this.message}\n\nHow to fix: ${this.fix}` : this.message;
  }
}
