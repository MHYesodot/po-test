# gh-storage (Git data plane)

This service hosts **real bare Git repositories** on local disk and serves **Git Smart HTTP** using `git http-backend`.

## Endpoints

- `GET /healthz`
- `POST /repos/:repoId/init` — creates `/tmp/gh-storage/repos/<repoId>.git` (bare repo)
- `GET /repos/:repoId` — repo info + clone URL
- `GET /repos/:repoId/exists` — lightweight probe
- `GET/POST /git/:owner/:name.git/*` — Git Smart HTTP (clone/fetch; push when enabled)
- `GET/POST /git/:repoId/*` — legacy/compat (still supported)

## Local testing

1) Start stack (recommended):

- `bash scripts/dev.sh --git-hosting-only`

2) Create a repo in the web UI (`/git-hosting/repos`) or via metadata.

3) Clone:

- `git clone http://localhost:7104/git/<owner>/<repo>.git`

## Auth (v0)

When `REQUIRE_AUTH=true`, all git HTTP requests require a token that passes `gh-auth POST /authorize`.

Dev flow:

1) Create a Personal Access Token (PAT) for a Codeza user id.

If `INTERNAL_API_KEY` is set on `gh-auth`, you must pass `-H 'x-internal-api-key: ...'`.

- `curl -sS -XPOST http://localhost:7102/pats -H 'content-type: application/json' -d '{"userId":"<codezaUserId>","name":"local","scopes":["REPO_WRITE"]}'`

2) Grant access to a repoId (role READ/WRITE/etc):

- `curl -sS -XPOST http://localhost:7102/grants -H 'content-type: application/json' -d '{"userId":"<codezaUserId>","repoId":"<repoId>","role":"WRITE"}'`

3) Use Git over HTTP Basic (password = PAT):

- `git clone http://anyuser:<pat>@localhost:7104/git/<owner>/<repo>.git`

(Git will send HTTP Basic automatically; storage uses the password as the access token.)

## Notes

- This is **v0**: no auth yet. Next milestone is enforcing read/write via `auth-service` tokens.
- The storage layout is local-disk for now; later we can move to sharded storage with replication and object-storage packfiles.
