import { getOrCreateCorrelationIdFromRequest } from "@/lib/observability/correlation";

function generateCorrelationIdV1(): string {
  const uuid = globalThis.crypto?.randomUUID?.();
  if (uuid) return uuid;
  return `cid_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

export function getGitHostingInternalApiKey(): string | null {
  const k = (process.env.GH_AUTH_INTERNAL_API_KEY ?? "").trim();
  return k || null;
}

export function requireGitHostingInternalApiKey(): string {
  const k = getGitHostingInternalApiKey();
  if (!k) throw new Error("missing_config: GH_AUTH_INTERNAL_API_KEY");
  return k;
}

export function buildGitHostingInternalHeaders(opts: {
  apiKey: string;
  req?: Request;
  correlationId?: string;
  internalUserId?: string | null;
  actorUserId?: string | null;
}): Record<string, string> {
  const correlationId =
    opts.correlationId ?? (opts.req ? getOrCreateCorrelationIdFromRequest(opts.req) : generateCorrelationIdV1());

  const headers: Record<string, string> = {
    "x-internal-api-key": opts.apiKey,
    "x-correlation-id": correlationId,
  };

  if (opts.internalUserId) headers["x-internal-user-id"] = opts.internalUserId;
  if (opts.actorUserId) headers["x-internal-actor-user-id"] = opts.actorUserId;

  return headers;
}
