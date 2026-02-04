import { z } from 'zod';

const envSchema = z.object({
  PORT: z.coerce.number().int().min(1).max(65535).default(7101),
  LOG_LEVEL: z.string().default('info'),
  DATABASE_URL: z.string().min(1),

  // gh-auth (for audit emission)
  AUTH_BASE_URL: z.string().url().default('http://localhost:7102'),
  // shared secret used by gh-auth to protect privileged internal endpoints
  INTERNAL_API_KEY: z.string().min(16)
});

export type Env = z.infer<typeof envSchema>;

export function loadEnv(processEnv: NodeJS.ProcessEnv): Env {
  const parsed = envSchema.safeParse(processEnv);
  if (!parsed.success) {
    const message = parsed.error.issues.map(i => `${i.path.join('.')}: ${i.message}`).join('\n');
    throw new Error(`Invalid env:\n${message}`);
  }
  return parsed.data;
}
