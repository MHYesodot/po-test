# Runbook — RBAC smoke test (Git push revoke)

Note: this document lives under `git-hosting/docs/**` as a legacy/working planning artifact. Platform-wide standards and contracts are authoritative under `docs/**`.
See: `docs/architecture/docs_topology_migration_plan.md`.

Goal: prove that repo grants immediately affect Git Smart HTTP authorization on the real domain path.

This smoke test verifies:
- With an `ADMIN` repo grant + a PAT with `REPO_WRITE`, `git push` succeeds.
- After revoking the grant, the same PAT is denied (`403`) and `git push` fails.

## Prereqs

- Local git-hosting stack running (at least `gh-auth` and `gh-storage` wired to the public domain via your tunnel/edge).
- `gh-auth` reachable at `http://localhost:7102/healthz`.
- Tools installed: `git`, `curl`, `python3`, `uuidgen`.

## Run

One command:

- `bash git-hosting/scripts/run-smoke-rbac-public.sh`

Output is captured to:
- `/tmp/smoke-rbac-public.out`

## Configuration (env vars)

These are optional; defaults work in most dev setups.

- `AUTH_BASE_URL` (default `http://localhost:7102`)
- `INTERNAL_KEY`
  - Required.
  - Must match the server’s `INTERNAL_API_KEY` value.

Reference (authoritative trust model):

- `docs/kernel/pep_standard_v0.md`
- `OWNER_HANDLE` (default `michael`)
- `REPO_ID`, `REPO_NAME`, `GIT_URL`
  - Use these to target a specific repo instead of auto-picking from `/tmp/gh-storage`.

Example:

- `OWNER_HANDLE=michael REPO_ID=<repoId> REPO_NAME=<name> bash git-hosting/scripts/run-smoke-rbac-public.sh`

## Expected results

A successful run prints (in the output file):
- `probe before revoke: HTTP 200`
- `push before revoke: OK`
- `probe after revoke: HTTP 403`
- `push after revoke: FAILED as expected`
- `OK: RBAC smoke test passed`

## Troubleshooting

- If you see `probe before revoke: HTTP 403`:
  - Confirm the grant exists for that `repoId` and the PAT has `REPO_WRITE`.
  - Confirm the storage service is running the latest code (it self-heals `http.receivepack/http.uploadpack`).

- If clone succeeds but push fails with `403`:
  - Check the same `repoId` is being authorized (owner/name mapping vs by-id).
  - Check `/tmp/gh-auth.log` for `authorize.allow.by_grant` entries.

- If the script fails before running:
  - Ensure `gh-auth` is healthy: `curl -f http://localhost:7102/healthz`.
