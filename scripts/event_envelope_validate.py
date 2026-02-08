#!/usr/bin/env python3

import json
import sys
from datetime import datetime
from pathlib import Path

REQUIRED_TOP_LEVEL = [
    "event_id",
    "type",
    "version",
    "occurred_at",
    "recorded_at",
    "principal_id",
    "org_id",
    "workspace_id",
    "artifact_ref",
    "correlation_id",
    "causation_id",
    "payload",
    "metadata",
]


def _parse_iso8601(value: str) -> datetime:
    # Accept trailing 'Z' as UTC.
    v = value.replace("Z", "+00:00")
    return datetime.fromisoformat(v)


def _fail(msg: str) -> None:
    print(f"ERROR: {msg}", file=sys.stderr)
    sys.exit(1)


def _require_str(obj: dict, key: str) -> None:
    val = obj.get(key)
    if not isinstance(val, str) or not val.strip():
        _fail(f"{key} must be a non-empty string")


def validate_event(evt: dict) -> None:
    if not isinstance(evt, dict):
        _fail("each event must be an object")

    for k in REQUIRED_TOP_LEVEL:
        if k not in evt:
            _fail(f"missing required field: {k}")

    _require_str(evt, "event_id")
    _require_str(evt, "type")
    if not isinstance(evt.get("version"), int):
        _fail("version must be an integer")

    _require_str(evt, "occurred_at")
    _require_str(evt, "recorded_at")

    try:
        occurred_at = _parse_iso8601(evt["occurred_at"])
        recorded_at = _parse_iso8601(evt["recorded_at"])
    except Exception as e:
        _fail(f"invalid occurred_at/recorded_at timestamp: {e}")

    if recorded_at < occurred_at:
        _fail("recorded_at must be >= occurred_at")

    _require_str(evt, "principal_id")
    _require_str(evt, "org_id")
    _require_str(evt, "workspace_id")
    _require_str(evt, "correlation_id")
    _require_str(evt, "causation_id")

    artifact_ref = evt.get("artifact_ref")
    if not isinstance(artifact_ref, dict):
        _fail("artifact_ref must be an object")
    if set(artifact_ref.keys()) != {"type", "id"}:
        _fail("artifact_ref must contain exactly {type, id}")
    if not isinstance(artifact_ref.get("type"), str) or not artifact_ref["type"].strip():
        _fail("artifact_ref.type must be a non-empty string")
    if not isinstance(artifact_ref.get("id"), str) or not artifact_ref["id"].strip():
        _fail("artifact_ref.id must be a non-empty string")

    payload = evt.get("payload")
    if not isinstance(payload, dict):
        _fail("payload must be an object")
    if "schema" not in payload or "data" not in payload:
        _fail("payload must contain schema and data")
    if not isinstance(payload.get("schema"), str) or not payload["schema"].strip():
        _fail("payload.schema must be a non-empty string")
    # payload.data can be any JSON value, but we require it to exist.

    metadata = evt.get("metadata")
    if not isinstance(metadata, dict):
        _fail("metadata must be an object")
    for k, v in metadata.items():
        if not isinstance(k, str):
            _fail("metadata keys must be strings")
        if not isinstance(v, (str, int, float, bool)) and v is not None:
            _fail("metadata values must be scalar JSON types")


def main() -> None:
    repo_root = Path(__file__).resolve().parents[1]
    examples = repo_root / "docs" / "kernel" / "event_envelope_v1_examples.json"

    if not examples.exists():
        _fail(f"examples file not found: {examples}")

    try:
        data = json.loads(examples.read_text(encoding="utf-8"))
    except Exception as e:
        _fail(f"failed to parse JSON: {e}")

    if not isinstance(data, list) or not data:
        _fail("examples JSON must be a non-empty array")

    for idx, evt in enumerate(data):
        try:
            validate_event(evt)
        except SystemExit:
            print(f"(at index {idx})", file=sys.stderr)
            raise

    print(f"OK: validated {len(data)} event envelope v1 example(s)")


if __name__ == "__main__":
    main()
