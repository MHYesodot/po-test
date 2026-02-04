import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).optional().default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(7102),
  LOG_LEVEL: z.string().default('info'),
  DATABASE_URL: z.string().min(1),
  AUTH_JWT_SECRET: z.string().min(16),
  AUTH_ACCESS_TOKEN_TTL_SECONDS: z.coerce.number().int().min(60).max(86400).default(900),

  // If set, endpoints that manage PATs require this header:
  //   x-internal-api-key: <INTERNAL_API_KEY>
  INTERNAL_API_KEY: z.string().min(16),

  // Audit retention (pruning runs in-process, best-effort)
  AUDIT_RETENTION_DAYS: z.coerce.number().int().min(1).max(3650).default(90),
  AUDIT_PRUNE_INTERVAL_MINUTES: z.coerce.number().int().min(5).max(24 * 60).default(60),

  // Optional Redis for distributed rate limiting / coordination.
  REDIS_URL: z.string().min(1).optional(),

  // Privileged internal endpoints (/pats, /grants, /audit*) rate limiting.
  PRIVILEGED_RATE_LIMIT_MAX_PER_MINUTE: z.coerce.number().int().min(1).max(10000).default(300),

  // Public endpoint (/authorize) brute-force protection.
  // Note: requests typically originate from gh-storage; keying uses forwarded client IP when available.
  AUTHORIZE_RATE_LIMIT_MAX_PER_MINUTE: z.coerce.number().int().min(1).max(100000).default(1200),

  // Optional: if provided, PAT verification uses HMAC(secret, token) instead of raw SHA256(token).
  // If omitted, AUTH_JWT_SECRET is used.
  PAT_HMAC_SECRET: z.string().min(16).optional(),

  // Used to verify repo ownership as a fallback (owner gets implicit access).
  METADATA_BASE_URL: z.string().min(1).default('http://localhost:7101')
});

export type Env = z.infer<typeof envSchema>;

function isPlaceholderSecret(v: string): boolean {
  const s = v.trim().toLowerCase();
  if (!s) return true;
  return (
    s === 'replace-me' ||
    s.includes('replace-me') ||
    s.includes('change-me') ||
    s.startsWith('dev-') ||
    s.includes('dev-secret')
  );
}

function requireNonPlaceholderInProduction(env: Env, key: keyof Env) {
  if (env.NODE_ENV !== 'production') return;
  const raw = env[key];
  if (typeof raw !== 'string') return;
  if (isPlaceholderSecret(raw)) {
    throw new Error(`Invalid env:\n${String(key)}: Must be a strong, non-placeholder secret in production`);
  }
}

export function loadEnv(processEnv: NodeJS.ProcessEnv): Env {
  const parsed = envSchema.safeParse(processEnv);
  if (!parsed.success) {
    const message = parsed.error.issues.map(i => `${i.path.join('.')}: ${i.message}`).join('\n');
    throw new Error(`Invalid env:\n${message}`);
  }

  // Production guardrails: never allow placeholder secrets.
  requireNonPlaceholderInProduction(parsed.data, 'AUTH_JWT_SECRET');
  requireNonPlaceholderInProduction(parsed.data, 'INTERNAL_API_KEY');
  if (parsed.data.PAT_HMAC_SECRET) {
    requireNonPlaceholderInProduction(parsed.data, 'PAT_HMAC_SECRET');
  }

  return parsed.data;
}
