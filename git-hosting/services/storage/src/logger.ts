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
  return {
    level,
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
