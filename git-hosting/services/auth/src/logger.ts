import { getCorrelationIdFromLogContext } from '@po/kernel/logContext';

export const LOG_REDACT_PATHS = [
  // Never log secrets from headers
  'req.headers.authorization',
  'req.headers.cookie',
  'req.headers["x-internal-api-key"]',
  'req.headers["x-api-key"]',

  // Never log secrets from bodies (e.g. /authorize)
  'req.body.accessToken',
  'req.body.token',
  'req.body.password',
  'req.body.pat',
  'req.body.patToken',
  'req.body.refreshToken'
];

export function getLoggerOptions(level: string) {
  const envVar = (process.env.ENV || '').toLowerCase();
  const env: 'dev' | 'staging' | 'prod' | 'ci' =
    envVar === 'ci' || envVar === 'prod' || envVar === 'staging' || envVar === 'dev'
      ? (envVar as 'dev' | 'staging' | 'prod' | 'ci')
      : process.env.CI
        ? 'ci'
        : process.env.NODE_ENV === 'production'
          ? 'prod'
          : process.env.NODE_ENV === 'staging'
            ? 'staging'
            : 'dev';

  return {
    level,
    base: { service: 'git-auth', env },
    messageKey: 'msg',
    timestamp: () => `,"ts":"${new Date().toISOString()}"`,
    formatters: {
      level(label: string) {
        return { level: label };
      }
    },
    mixin() {
      const correlationId = getCorrelationIdFromLogContext();
      return correlationId ? { correlation_id: correlationId } : {};
    },
    redact: {
      paths: LOG_REDACT_PATHS,
      censor: '[REDACTED]'
    }
  };
}
