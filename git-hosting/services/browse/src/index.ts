import 'dotenv/config';
import Fastify from 'fastify';

import { loadEnv } from './env.js';
import { registerHealthRoutes } from './routes/health.js';
import { registerBrowseRoutes } from './routes/browse.js';

const env = loadEnv(process.env);

const app = Fastify({
  logger: {
    level: env.LOG_LEVEL
  }
});

await registerHealthRoutes(app);
await registerBrowseRoutes(app, {
  gitProjectRoot: env.GIT_PROJECT_ROOT,
  metadataBaseUrl: env.METADATA_BASE_URL,
  authBaseUrl: env.AUTH_BASE_URL,
  internalApiKey: env.INTERNAL_API_KEY
});

await app.listen({ port: env.PORT, host: '0.0.0.0' });
