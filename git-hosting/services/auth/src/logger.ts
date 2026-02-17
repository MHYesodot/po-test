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
