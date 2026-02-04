import 'dotenv/config';

import Fastify from 'fastify';
import { loadEnv } from './env.js';
import { registerHealthRoutes } from './routes/health.js';
import { registerGitHttpRoutes } from './routes/git-http.js';
import { registerRepoAdminRoutes } from './routes/repo-admin.js';
import { getLoggerOptions } from './logger.js';

const env = loadEnv(process.env);

const app = Fastify({
  logger: getLoggerOptions(env.LOG_LEVEL),
  // Git pushes can exceed Fastify's small default body limit.
  // NOTE: requests for Git content-types are buffered by the parser in this Fastify version.
  bodyLimit: 256 * 1024 * 1024
});

// Git Smart HTTP uses custom content-types like:
// - application/x-git-upload-pack-request
// - application/x-git-receive-pack-request
// Fastify returns 415 unless we register a parser for them.
// NOTE: This Fastify version supports only 'string'/'buffer' parsing.
// This means requests are buffered before our handler runs.
app.addContentTypeParser(
  /^application\/x-git-(upload|receive)-pack-request(?:;.*)?$/,
  { parseAs: 'buffer' },
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  (_req: any, payload: any, done: any) => done(null, payload)
);

await registerHealthRoutes(app);
await registerRepoAdminRoutes(app, {
  gitProjectRoot: env.GIT_PROJECT_ROOT,
  publicBaseUrl: env.PUBLIC_BASE_URL
});
await registerGitHttpRoutes(app, {
  gitProjectRoot: env.GIT_PROJECT_ROOT,
  publicBaseUrl: env.PUBLIC_BASE_URL,
  authBaseUrl: env.AUTH_BASE_URL,
  requireAuth: env.REQUIRE_AUTH,
  allowPush: env.ALLOW_PUSH
});

await app.listen({ port: env.PORT, host: '0.0.0.0' });
