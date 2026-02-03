import crypto from 'node:crypto';

export type InternalKeyCheckResult =
  | { ok: true }
  | { ok: false; error: 'unauthorized' };

export function checkInternalApiKey(headers: Record<string, any>): InternalKeyCheckResult {
  const expected = process.env.INTERNAL_API_KEY;

  // Fail closed: privileged endpoints must always be protected.
  if (!expected) return { ok: false, error: 'unauthorized' };

  const provided = typeof headers['x-internal-api-key'] === 'string' ? headers['x-internal-api-key'].trim() : '';
  if (!provided) return { ok: false, error: 'unauthorized' };

  if (!timingSafeEqualUtf8(provided, expected)) return { ok: false, error: 'unauthorized' };
  return { ok: true };
}

export function timingSafeEqualUtf8(a: string, b: string): boolean {
  const aBuf = Buffer.from(a, 'utf8');
  const bBuf = Buffer.from(b, 'utf8');
  if (aBuf.length !== bBuf.length) return false;
  return crypto.timingSafeEqual(aBuf, bBuf);
}
