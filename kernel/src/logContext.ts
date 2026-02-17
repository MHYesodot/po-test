import { AsyncLocalStorage } from 'node:async_hooks';

type LogContext = {
  correlation_id?: string;
  [key: string]: unknown;
};

const als = new AsyncLocalStorage<LogContext>();

export function enterLogContext(ctx: LogContext): void {
  const existing = als.getStore() ?? {};
  als.enterWith({ ...existing, ...ctx });
}

export function getLogContext(): LogContext | undefined {
  return als.getStore();
}

export function getCorrelationIdFromLogContext(): string | undefined {
  return als.getStore()?.correlation_id;
}
