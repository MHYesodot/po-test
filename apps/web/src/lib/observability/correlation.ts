const CORRELATION_HEADER = "x-correlation-id";
const REQUEST_ID_HEADER = "x-request-id";

function generateCorrelationId(): string {
  const uuid = globalThis.crypto?.randomUUID?.();
  if (uuid) return uuid;
  return `cid_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

export function getOrCreateCorrelationIdFromRequest(req: Request): string {
  const fromCorrelation = req.headers.get(CORRELATION_HEADER);
  if (fromCorrelation) return fromCorrelation;

  const fromRequestId = req.headers.get(REQUEST_ID_HEADER);
  if (fromRequestId) return fromRequestId;

  return generateCorrelationId();
}
