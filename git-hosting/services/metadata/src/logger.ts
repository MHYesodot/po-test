import { getCorrelationIdFromLogContext } from '@po/kernel/logContext';

const LOG_REDACT_PATHS = [
  'req.headers.authorization',
  'req.headers.cookie',
  'req.headers["x-internal-api-key"]',
  'req.headers["x-api-key"]'
];

function detectEnv(): 'dev' | 'staging' | 'prod' | 'ci' {
  const envVar = (process.env.ENV || '').toLowerCase();
  if (envVar === 'ci' || envVar === 'prod' || envVar === 'staging' || envVar === 'dev') return envVar as any;
  if (process.env.CI) return 'ci';
  if (process.env.NODE_ENV === 'production') return 'prod';
  if (process.env.NODE_ENV === 'staging') return 'staging';
  return 'dev';
}

export function getLoggerOptions(level: string) {
  const env = detectEnv();

  return {
    level,
    base: { service: 'git-metadata', env },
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
