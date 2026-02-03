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
  INTERNAL_API_KEY: z.string().min(16).optional(),

  // Optional: if provided, PAT verification uses HMAC(secret, token) instead of raw SHA256(token).
  // If omitted, AUTH_JWT_SECRET is used.
  PAT_HMAC_SECRET: z.string().min(16).optional(),

  // Used to verify repo ownership as a fallback (owner gets implicit access).
  METADATA_BASE_URL: z.string().min(1).default('http://localhost:7101')
});

export type Env = z.infer<typeof envSchema>;

export function loadEnv(processEnv: NodeJS.ProcessEnv): Env {
  const parsed = envSchema.safeParse(processEnv);
  if (!parsed.success) {
    const message = parsed.error.issues.map(i => `${i.path.join('.')}: ${i.message}`).join('\n');
    throw new Error(`Invalid env:\n${message}`);
  }

  // Production safety: require INTERNAL_API_KEY for privileged endpoints.
  if (parsed.data.NODE_ENV === 'production' && !parsed.data.INTERNAL_API_KEY) {
    throw new Error('Invalid env:\nINTERNAL_API_KEY: Required in production');
  }

  return parsed.data;
}
