# VS Code Git credentials (HTTPS + PAT) — Runbook

Goal: explain how to clone/push to Codeza Git over HTTPS and how to fix cached-credentials issues (the most common cause of 401/403).

Scope note: this runbook is platform-owned under `docs/**`. For legacy Git-hosting docs, see `docs/layers/git-hosting/legacy_plans_index.md`.

## Clone/Push

- Clone URL (example):
  - `https://app.getcodeza.com/git/<owner>/<repo>.git`

- When Git/VS Code asks for credentials:
  - **Username**: any text (e.g. `codeza` or your email). It is not used for auth.
  - **Password**: a **Personal Access Token (PAT)** issued by Codeza.

Note: this is not your Codeza password; it’s a token similar to GitHub/GitLab.

## Where to create a PAT

- UI: `/settings/access-tokens`
- Create a token with the right scope:
  - Read-only: `REPO_READ`
  - Push: `REPO_WRITE`

## Quick troubleshooting

### Values you need (no internal access)

To operate only against the real domain, you do not need any internal userId or internal API keys.

- **Owner handle**: your Codeza username used in the URL.
  - Example: `https://app.getcodeza.com/git/michael/my-repo.git` → handle is `michael`
- **PAT token**: created in `/settings/access-tokens` and copied once.

## E2E (public domain)

1) Create a repo in the UI and copy the Git URL.
2) Create a PAT with `REPO_WRITE` and copy it.
3) Run (recommended; avoids putting tokens into shell history):

- `bash git-hosting/scripts/run-git-e2e-public.sh`

Or via env vars:

- `GH_E2E_GIT_URL="https://app.getcodeza.com/git/<owner>/<repo>.git" GH_E2E_PAT_TOKEN="cz_pat_..." bash git-hosting/scripts/git-e2e.sh`

Optional (revoke flow):

- `GH_E2E_PROMPT_REVOKE=1 ...`

## 403 on push

In most cases it’s one of:
1) VS Code is sending an old token saved in your credential helper
2) The token lacks scope/grants for the repo

Try:
- Create a fresh PAT with `REPO_WRITE` and retry.
- Ensure VS Code is actually using the new token (see next section).

## Delete cached credentials (so VS Code prompts again)

This depends on your git credential helper.

### Linux

Check which helper you use:
- `git config --global credential.helper`

Common options:
- `manager-core` (Git Credential Manager)
- `libsecret`
- `store` (plain text file)

If `store`:
- Open `~/.git-credentials` and delete the line for `app.getcodeza.com`.

If `manager-core`:
- Run `git credential-manager-core erase`
  - Host: `app.getcodeza.com`
  - Protocol: `https`

If `libsecret`:
- Use your Passwords/Secrets UI (GNOME Keyring), find `app.getcodeza.com`, delete it.

### macOS

- Keychain Access → search `app.getcodeza.com` / `git:https://app.getcodeza.com` → delete.
- If using the `osxkeychain` helper:
  - `printf "protocol=https\nhost=app.getcodeza.com\n\n" | git credential-osxkeychain erase`

### Windows

- Windows Credential Manager → Windows Credentials → find `app.getcodeza.com` → delete.
- Or CLI (GCM):
  - `git credential-manager-core erase`
    - Host: `app.getcodeza.com`
    - Protocol: `https`

### VS Code

- VS Code uses your system git + credential helper.
- If VS Code keeps sending an old token, delete credentials via the system helper above and retry.

## Inspect what Git is sending (without leaking tokens)

- `GIT_CURL_VERBOSE=1 git push ...`

Do not paste the output into public channels; it may include auth headers.

## 401 vs 403

- **401**: missing/invalid/expired token → unauthorized
- **403**: token is valid but lacks permission (grants/role) or the request is denied by authorization rules

## Local development

If running the local stack:
- `bash scripts/dev.sh --git-hosting-only`
- Run E2E:
  - `bash git-hosting/scripts/git-e2e.sh` (with appropriate env vars)
