export const CORRELATION_ID_HEADER = "x-correlation-id";
export const REQUEST_ID_HEADER = "x-request-id";

export type HeaderGetter = {
  get(name: string): string | null;
};

function isHeaderGetter(value: unknown): value is HeaderGetter {
  return (
    !!value &&
    typeof value === "object" &&
    "get" in value &&
    typeof (value as { get?: unknown }).get === "function"
  );
}

function headerValueFromRecord(headers: Record<string, string | string[] | undefined>, name: string) {
  const key = name.toLowerCase();
  const direct = headers[key] ?? headers[name] ?? headers[name.toUpperCase()];
  if (!direct) return undefined;
  if (Array.isArray(direct)) return direct[0];
  return direct;
}

function getRandomUuid(): string {
  const anyCrypto = (globalThis as unknown as { crypto?: { randomUUID?: () => string } }).crypto;
  if (anyCrypto?.randomUUID) return anyCrypto.randomUUID();

  // Last-resort fallback: not cryptographically strong, but guarantees a non-empty id.
  return `corr_${Date.now()}_${Math.random().toString(16).slice(2)}`;
}

export function getOrCreateCorrelationId(
  headers:
    | HeaderGetter
    | Record<string, string | string[] | undefined>
    | undefined,
): string {
  if (!headers) return getRandomUuid();

  const raw = isHeaderGetter(headers)
    ? headers.get(CORRELATION_ID_HEADER) ?? headers.get(REQUEST_ID_HEADER)
    : headerValueFromRecord(headers, CORRELATION_ID_HEADER) ?? headerValueFromRecord(headers, REQUEST_ID_HEADER);

  if (raw && raw.trim().length > 0) return raw.trim();
  return getRandomUuid();
}
