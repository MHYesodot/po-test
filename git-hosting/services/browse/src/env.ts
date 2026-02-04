import { z } from 'zod';

const envSchema = z.object({
  PORT: z.coerce.number().int().min(1).max(65535).default(7105),
  LOG_LEVEL: z.string().default('info'),
  GIT_PROJECT_ROOT: z.string().min(1).default('/tmp/gh-storage/repos'),
  METADATA_BASE_URL: z.string().url().default('http://localhost:7101'),
  AUTH_BASE_URL: z.string().url().default('http://localhost:7102'),
  INTERNAL_API_KEY: z.string().min(1)
});

export type Env = z.infer<typeof envSchema>;

export function loadEnv(processEnv: NodeJS.ProcessEnv): Env {
  const parsed = envSchema.safeParse(processEnv);
  if (!parsed.success) {
    const message = parsed.error.issues
      .map((i: { path: (string | number)[]; message: string }) => `${i.path.join('.')}: ${i.message}`)
      .join('\n');
    throw new Error(`Invalid env:\n${message}`);
  }
  return parsed.data;
}
