import { z } from 'zod';

const envSchema = z.object({
  PORT: z.coerce.number().int().min(1).max(65535).default(7103),
  LOG_LEVEL: z.string().default('info'),
  METADATA_BASE_URL: z.string().url(),
  INTERNAL_API_KEY: z.string().min(1),
  STORAGE_BASE_URL: z.string().url().default('http://localhost:7104'),
  PUBLIC_GIT_HTTP_BASE_URL: z.string().url().optional(),
  REDIS_URL: z.string().min(1),
  ROUTE_CACHE_TTL_SECONDS: z.coerce.number().int().min(1).max(3600).default(10)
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
