#!/usr/bin/env bash
set -euo pipefail

ROOT=""
if command -v git >/dev/null 2>&1; then
  ROOT="$(git rev-parse --show-toplevel 2>/dev/null || true)"
fi
if [[ -z "$ROOT" ]]; then
  ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
fi

export ROOT

if ! command -v python3 >/dev/null 2>&1; then
  echo "ERROR: python3 is required for docs link scan." >&2
  exit 2
fi

python3 - <<'PY'
import os
import re
import sys

root = os.environ.get("ROOT")
docs_dir = os.path.join(root, "docs")

if not os.path.isdir(docs_dir):
    print(f"ERROR: docs/ not found at {docs_dir}", file=sys.stderr)
    sys.exit(2)

md_link = re.compile(r"\[[^\]]*\]\(([^)]+)\)")

IGNORED_SCHEMES = ("http://", "https://", "mailto:")
IGNORED_PREFIXES = ("#",)
IGNORED_EXTS = (".png", ".jpg", ".jpeg", ".gif", ".svg", ".webp")

missing = []
warn_deep_legacy = []
legacy_index = os.path.normpath(os.path.join(docs_dir, "layers", "git-hosting", "legacy_plans_index.md"))
topology_plan = os.path.normpath(os.path.join(docs_dir, "architecture", "docs_topology_migration_plan.md"))

for dirpath, _, filenames in os.walk(docs_dir):
    for fn in filenames:
        if not fn.endswith(".md"):
            continue
        path = os.path.join(dirpath, fn)
        try:
            text = open(path, "r", encoding="utf-8").read()
        except Exception as e:
            print(f"ERROR: cannot read {path}: {e}", file=sys.stderr)
            sys.exit(2)

        # Warn if platform docs deep-link into legacy docs (prefer via legacy index)
        norm_path = os.path.normpath(path)
        is_layer_doc = os.path.normpath(os.path.join(docs_dir, "layers")) in norm_path
        is_allowed = norm_path in (legacy_index, topology_plan) or is_layer_doc
        if not is_allowed and "git-hosting/docs/" in text:
            warn_deep_legacy.append(path)

        for raw_target in md_link.findall(text):
            target = raw_target.strip()

            # Strip optional title: (path "title")
            if " " in target and not target.startswith("<"):
                target = target.split(" ", 1)[0]

            if not target or target.startswith(IGNORED_SCHEMES) or target.startswith(IGNORED_PREFIXES):
                continue

            # Remove angle brackets around targets: <path>
            if target.startswith("<") and target.endswith(">"):
                target = target[1:-1].strip()

            # Strip fragment
            target_no_frag = target.split("#", 1)[0]

            # Ignore non-file targets
            if not target_no_frag:
                continue
            if target_no_frag.startswith(("/", "\\")):
                # Repo-absolute links are not supported by this scan
                continue
            if target_no_frag.endswith(IGNORED_EXTS):
                continue

            # If it looks like a file path, validate it exists
            # (we only validate local relative links)
            resolved = os.path.normpath(os.path.join(os.path.dirname(path), target_no_frag))

            # Skip if link points outside repo root
            if not resolved.startswith(root):
                continue

            # Only validate when it has an extension (or ends with /README.md style)
            if os.path.splitext(target_no_frag)[1] == "":
                continue

            if not os.path.exists(resolved):
                missing.append((path, raw_target, resolved))

if warn_deep_legacy:
    print("WARN: Some docs reference legacy paths under git-hosting/docs/ directly.")
    print("      Prefer linking via docs/layers/git-hosting/legacy_plans_index.md when possible.")
    for p in sorted(set(warn_deep_legacy)):
        rel = os.path.relpath(p, root)
        print(f"      - {rel}")
    print("")

if missing:
    print("ERROR: Missing local link targets:")
    for src, raw, resolved in missing:
        src_rel = os.path.relpath(src, root)
        res_rel = os.path.relpath(resolved, root)
        print(f"- {src_rel}: ({raw}) -> {res_rel} not found")
    sys.exit(1)

print("OK: docs link scan passed (local targets exist).")
PY