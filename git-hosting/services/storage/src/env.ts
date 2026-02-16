import { z } from 'zod';

const envSchema = z.object({
  PORT: z.coerce.number().int().min(1).max(65535).default(7104),
  LOG_LEVEL: z.string().default('info'),
  GIT_PROJECT_ROOT: z.string().min(1).default('/tmp/gh-storage/repos'),
  PUBLIC_BASE_URL: z.string().url().default('http://localhost:7104'),
  AUTH_BASE_URL: z.string().url().default('http://localhost:7102'),
  INTERNAL_API_KEY: z.string().optional().default(''),
  RATE_LIMIT_ENABLED: z
    .preprocess((v: unknown) => (typeof v === 'string' ? v.toLowerCase() : v), z.union([z.boolean(), z.enum(['true', 'false'])]))
    .default(true)
    .transform((v: boolean | 'true' | 'false') => (typeof v === 'boolean' ? v : v === 'true')),
  RATE_LIMIT_READ_MAX: z.coerce.number().int().min(1).default(1200),
  RATE_LIMIT_WRITE_MAX: z.coerce.number().int().min(1).default(120),
  RATE_LIMIT_MISSING_AUTH_MAX: z.coerce.number().int().min(1).default(60),
  RATE_LIMIT_TIME_WINDOW_MS: z.coerce.number().int().min(1000).default(60_000),
  RATE_LIMIT_ALLOWLIST: z.string().optional().default(''),
  REQUIRE_AUTH: z
    .preprocess((v: unknown) => (typeof v === 'string' ? v.toLowerCase() : v), z.union([z.boolean(), z.enum(['true', 'false'])]))
    .default(true)
    .transform((v: boolean | 'true' | 'false') => (typeof v === 'boolean' ? v : v === 'true')),
  ALLOW_PUSH: z
    .preprocess((v: unknown) => (typeof v === 'string' ? v.toLowerCase() : v), z.union([z.boolean(), z.enum(['true', 'false'])]))
    .default(true)
    .transform((v: boolean | 'true' | 'false') => (typeof v === 'boolean' ? v : v === 'true'))
});

export type Env = z.infer<typeof envSchema>;

export function loadEnv(processEnv: NodeJS.ProcessEnv): Env {
  const parsed = envSchema.safeParse(processEnv);
  if (!parsed.success) {
    const message = parsed.error.issues.map((i: { path: (string | number)[]; message: string }) => `${i.path.join('.')}: ${i.message}`).join('\n');
    throw new Error(`Invalid env:\n${message}`);
  }
  return parsed.data;
}
