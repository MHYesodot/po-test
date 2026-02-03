import crypto from 'node:crypto';

export function generatePatValue(): string {
  // 32 bytes -> 43 chars base64url (no padding). With prefix it’s still URL/CLI friendly.
  const raw = crypto.randomBytes(32);
  return `cz_pat_${raw.toString('base64url')}`;
}

export function hashPatToken(opts: { token: string; hmacSecret?: string }): string {
  const t = opts.token.trim();
  if (!t) throw new Error('token is required');

  if (opts.hmacSecret && opts.hmacSecret.trim().length > 0) {
    return crypto.createHmac('sha256', opts.hmacSecret).update(t, 'utf8').digest('hex');
  }

  return crypto.createHash('sha256').update(t, 'utf8').digest('hex');
}
