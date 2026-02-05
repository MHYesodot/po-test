import { z } from 'zod';

const envSchema = z.object({
  LOG_LEVEL: z.string().default('info'),
  NATS_URL: z.string().min(1).default('nats://localhost:4225'),
  STORAGE_BASE_URL: z.string().url().default('http://localhost:7104'),
  ENABLE_REPO_INIT: z
    .preprocess((v) => (typeof v === 'string' ? v.toLowerCase() : v), z.union([z.boolean(), z.enum(['true', 'false'])]))
    .default(true)
    .transform((v) => (typeof v === 'boolean' ? v : v === 'true')),
  ENABLE_REPO_PURGE: z
    .preprocess((v) => (typeof v === 'string' ? v.toLowerCase() : v), z.union([z.boolean(), z.enum(['true', 'false'])]))
    .default(true)
    .transform((v) => (typeof v === 'boolean' ? v : v === 'true'))
});

export type Env = z.infer<typeof envSchema>;

export function loadEnv(processEnv: NodeJS.ProcessEnv): Env {
  const parsed = envSchema.safeParse(processEnv);
  if (!parsed.success) {
    const message = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('\n');
    throw new Error(`Invalid env:\n${message}`);
  }
  return parsed.data;
}
