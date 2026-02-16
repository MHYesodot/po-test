export type ArtifactRef = {
  type: string;
  id: string;
};

export type EventPayload = {
  schema: string;
  data: unknown;
};

export type EventEnvelopeV1 = {
  event_id: string;
  type: string;
  version: number;
  occurred_at: string;
  recorded_at: string;
  principal_id: string;
  org_id: string;
  workspace_id: string;
  artifact_ref: ArtifactRef;
  correlation_id: string;
  causation_id: string;
  payload: EventPayload;
  metadata: Record<string, string | number | boolean | null>;
};

function assertNonEmptyString(value: unknown, field: string): asserts value is string {
  if (typeof value !== "string" || !value.trim()) {
    throw new Error(`${field} must be a non-empty string`);
  }
}

function assertIso8601(value: string, field: string) {
  // Accept trailing 'Z' and basic ISO-8601 strings.
  const normalized = value.replace(/Z$/, "+00:00");
  const date = new Date(normalized);
  if (Number.isNaN(date.getTime())) {
    throw new Error(`${field} must be a valid ISO-8601 timestamp`);
  }
}

export function assertEventEnvelopeV1(evt: unknown): asserts evt is EventEnvelopeV1 {
  if (!evt || typeof evt !== "object") throw new Error("event must be an object");
  const e = evt as Record<string, unknown>;

  assertNonEmptyString(e.event_id, "event_id");
  assertNonEmptyString(e.type, "type");
  if (typeof e.version !== "number" || !Number.isInteger(e.version)) {
    throw new Error("version must be an integer");
  }

  assertNonEmptyString(e.occurred_at, "occurred_at");
  assertNonEmptyString(e.recorded_at, "recorded_at");
  assertIso8601(e.occurred_at, "occurred_at");
  assertIso8601(e.recorded_at, "recorded_at");

  const occurred = new Date(e.occurred_at.replace(/Z$/, "+00:00")).getTime();
  const recorded = new Date(e.recorded_at.replace(/Z$/, "+00:00")).getTime();
  if (recorded < occurred) {
    throw new Error("recorded_at must be >= occurred_at");
  }

  assertNonEmptyString(e.principal_id, "principal_id");
  assertNonEmptyString(e.org_id, "org_id");
  assertNonEmptyString(e.workspace_id, "workspace_id");
  assertNonEmptyString(e.correlation_id, "correlation_id");
  assertNonEmptyString(e.causation_id, "causation_id");

  const artifact_ref = e.artifact_ref as Record<string, unknown> | undefined;
  if (!artifact_ref || typeof artifact_ref !== "object") {
    throw new Error("artifact_ref must be an object");
  }
  const keys = Object.keys(artifact_ref);
  if (keys.length !== 2 || !keys.includes("type") || !keys.includes("id")) {
    throw new Error("artifact_ref must contain exactly {type, id}");
  }
  assertNonEmptyString(artifact_ref.type, "artifact_ref.type");
  assertNonEmptyString(artifact_ref.id, "artifact_ref.id");

  const payload = e.payload as Record<string, unknown> | undefined;
  if (!payload || typeof payload !== "object") throw new Error("payload must be an object");
  assertNonEmptyString(payload.schema, "payload.schema");
  if (!("data" in payload)) throw new Error("payload must contain schema and data");

  const metadata = e.metadata as Record<string, unknown> | undefined;
  if (!metadata || typeof metadata !== "object") throw new Error("metadata must be an object");
  for (const [k, v] of Object.entries(metadata)) {
    if (typeof k !== "string") throw new Error("metadata keys must be strings");
    if (
      v !== null &&
      typeof v !== "string" &&
      typeof v !== "number" &&
      typeof v !== "boolean"
    ) {
      throw new Error("metadata values must be scalar JSON types");
    }
  }
}
