export const INTERNAL_USER_ID_HEADER = "x-internal-user-id";
export const INTERNAL_API_KEY_HEADER = "x-internal-api-key";

export type InternalActorHeadersV1 =
  | { kind: "none" }
  | { kind: "trusted"; principal_id: string }
  | {
      kind: "untrusted";
      principal_id: string;
      reason: "missing_expected_internal_api_key" | "missing_provided_internal_api_key" | "internal_api_key_mismatch";
    };

function headerValue(headers: Record<string, unknown>, name: string): string | null {
  const key = name.toLowerCase();
  const direct = (headers as any)[key] ?? (headers as any)[name] ?? (headers as any)[name.toUpperCase()];
  const raw = typeof direct === "string" ? direct : Array.isArray(direct) ? direct[0] : "";
  const trimmed = String(raw ?? "").trim();
  return trimmed.length > 0 ? trimmed : null;
}

export function parseInternalActorHeadersV1(
  headers: Record<string, unknown> | undefined,
  expectedInternalApiKey: string | undefined,
): InternalActorHeadersV1 {
  if (!headers) return { kind: "none" };

  const principalId = headerValue(headers, INTERNAL_USER_ID_HEADER);
  if (!principalId) return { kind: "none" };

  const expected = (expectedInternalApiKey ?? "").trim();
  if (!expected) {
    return { kind: "untrusted", principal_id: principalId, reason: "missing_expected_internal_api_key" };
  }

  const provided = headerValue(headers, INTERNAL_API_KEY_HEADER);
  if (!provided) {
    return { kind: "untrusted", principal_id: principalId, reason: "missing_provided_internal_api_key" };
  }

  if (provided !== expected) {
    return { kind: "untrusted", principal_id: principalId, reason: "internal_api_key_mismatch" };
  }

  return { kind: "trusted", principal_id: principalId };
}
