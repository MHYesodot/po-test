import { AsyncLocalStorage } from 'node:async_hooks';

type EnvLabel = 'dev' | 'staging' | 'prod' | 'ci';

type LogContext = {
  correlation_id?: string;
};

const als = new AsyncLocalStorage<LogContext>();

function detectEnv(): EnvLabel {
  const envVar = (process.env.ENV || '').toLowerCase();
  if (envVar === 'ci' || envVar === 'prod' || envVar === 'staging' || envVar === 'dev') return envVar;
  if (process.env.CI) return 'ci';
  if (process.env.NODE_ENV === 'production') return 'prod';
  if (process.env.NODE_ENV === 'staging') return 'staging';
  return 'dev';
}

export function runWithLogContext<T>(ctx: LogContext, fn: () => T): T {
  const existing = als.getStore() ?? {};
  return als.run({ ...existing, ...ctx }, fn);
}

export function getCorrelationIdFromLogContext(): string | undefined {
  return als.getStore()?.correlation_id;
}

export const LOG_REDACT_PATHS = [
  // Defensive: if request options ever get logged.
  'headers.authorization',
  'headers.cookie',

  // Defensive: internal service trust headers/keys.
  'headers["x-internal-api-key"]',
  'headers["x-api-key"]'
];

export function getLoggerOptions(level: string) {
  const env = detectEnv();

  return {
    level,
    base: { service: 'git-provisioner', env },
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
