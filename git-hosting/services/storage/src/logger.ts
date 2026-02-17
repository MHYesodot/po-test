import { getCorrelationIdFromLogContext } from '@po/kernel/logContext';

export const LOG_REDACT_PATHS = [
  'req.headers.authorization',
  'req.headers.cookie',
  // Defensive: if any internal/admin endpoints ever use keys.
  'req.headers["x-internal-api-key"]',

  // Defensive: if request bodies are ever logged.
  'req.body.accessToken',
  'req.body.token',
  'req.body.password'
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
    base: { service: 'git-storage', env },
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
