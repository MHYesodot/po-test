# Epic — Repo browsing UI (GitHub/GitLab parity) (CZGIT-180)

Note: this document lives under `git-hosting/docs/**` as a legacy/working planning artifact. Platform-wide standards and contracts are authoritative under `docs/**`.
See: `docs/architecture/docs_topology_migration_plan.md`.

מטרה: לאפשר ללקוח “לראות את הריפו” כמו פלטפורמות רימוט אמיתיות (GitHub/GitLab):
branches/tags/commits, browsing tree + file viewer, README rendering, ו־permalinks.

Non-goals (בשלב הזה): PRs/Reviews, Branch protection rules, full-text code search, CI/CD.

## URL scheme (GitLab-style)

Public repo browsing uses the GitLab-style path format (with `/-/`):
- `/<owner>/<repo>` (overview)
- `/<owner>/<repo>/-/tree/<ref>/<path?>` (code browser)
- `/<owner>/<repo>/-/blob/<ref>/<path>` (file viewer)
- `/<owner>/<repo>/-/commits/<ref?>` (commits list)
- `/<owner>/<repo>/-/commit/<sha>` (commit detail)
- `/<owner>/<repo>/-/branches` (branches)
- `/<owner>/<repo>/-/tags` (tags)

`/git-hosting/*` remains the authenticated “control UI” (create repo, settings, members, tokens).

### Reserved routes / collisions
Because the main app already uses top-level routes (e.g. `/u/*`, `/settings/*`, `/admin/*`, `/api/*`, `/git/*`, `/git-hosting/*`), we must define a reserved-word policy so owners cannot take over those namespaces.

- **Rule**: owner handles cannot equal any reserved top-level route segment.
- **Reserved** (minimum): `api`, `admin`, `auth`, `git`, `git-hosting`, `settings`, `u`, `messages`, `notifications`, `privacy`, `terms`, `about`, `projects`, `spaces`.
- **DoD**: signup/rename validation rejects reserved owner handles and returns a friendly error.

## Principles / DoD (Production-grade)
- **Correctness**: כל view מתבסס על ref/commit SHA, ותומך ב־default branch.
- **Security**:
  - אין shell injection (no string interpolation into git commands).
  - rate limiting + output size limits (prevent repo bombs).
  - Markdown sanitization (no XSS).
- **Performance**:
  - pagination בכל רשימות (branches/commits/tags).
  - caching (ETag/If-None-Match או short TTL) על responses read-only.
- **AuthZ**:
  - PUBLIC readable without login.
  - PRIVATE/INTERNAL require `repo.read` authorization.
- **Observability**: structured logs + request ids; basic metrics counters.

---

## CZGIT-181 — URL model + repo pages (Routing + UX)

### CZGIT-181-S1 (UX) — Repo home page (Overview)
- **Route**: `apps/web/src/app/[owner]/[name]/page.tsx`
- **Sections**:
  - Repo header (name, visibility pill, clone URL copy)
  - Default branch selector
  - Latest commit summary
  - README preview (if present)
- **DoD**:
  - Works for public repo without session.
  - Private repo prompts login / shows 401-friendly state.

### CZGIT-181-S2 (UX) — Code tab + breadcrumbs
- **Route**: `apps/web/src/app/[owner]/[name]/-/tree/[...path]/page.tsx`
- **UX**:
  - breadcrumbs
  - file/folder icon list
  - branch selector persists via query `?ref=`
  - responsive files list: desktop columns; on mobile show commit+updated meta under filename
  - long commit subjects shortened with ellipsis (full text on hover)
  - no per-row separator lines in the files list (cleaner look)
  - GitLab-style “Files” sidebar (folder tree) on desktop that:
    - expands along the current path
    - highlights the selected file
    - uses dynamic icon coloring by file type
    - is rendered as an overlay on the side (does not reduce the main content width)
    - includes a small chevron button to collapse/expand the sidebar (persisted)
    - main content should never render under the sidebar (auto padding when open)
    - padding applies to the full page (top header/controls + content), not just the table/blob card
    - no first-paint overlap/jump (SSR uses cookie for initial open/closed padding; client keeps cookie/localStorage in sync)
    - supports per-folder chevron expand/collapse without navigation (to close/open gaps)
    - chevrons work for any folder via on-demand loading (not only pre-expanded paths)
    - uses real file-type icons based on name + extension mapping

### CZGIT-181-S3 (UX) — File viewer
- **Route**: `apps/web/src/app/[owner]/[name]/-/blob/[...path]/page.tsx`
- **Features**:
  - syntax highlighting (GitLab-like)
  - line numbers + “copy lines”
  - clicking a line number toggles row highlight; click+drag selects a range; click again or outside clears; no scroll jump; Ctrl/Cmd+C copies selected lines (HTML formatted + plain text)
  - no per-line separator borders inside the code view
  - raw download link
  - interactive breadcrumbs (folder segments link to the correct tree path)
  - desktop: files sidebar overlay includes a chevron button to collapse/expand
  - file viewer top area (header + Path breadcrumbs) respects the sidebar padding (never renders under the sidebar)

### CZGIT-181-S4 (UX) — Commits pages
- **Routes**:
  - list: `apps/web/src/app/[owner]/[name]/-/commits/page.tsx`
  - detail: `apps/web/src/app/[owner]/[name]/-/commit/[sha]/page.tsx`

### CZGIT-181-S5 (UX) — Branches / Tags
- **Routes**:
  - branches: `apps/web/src/app/[owner]/[name]/-/branches/page.tsx`
  - tags: `apps/web/src/app/[owner]/[name]/-/tags/page.tsx`

---

## CZGIT-182 — Git Read API (Server-side) for UI

Decision: expose a **read-only HTTP API** that the web app uses, rather than reading directly from the filesystem.

### CZGIT-182-S1 (FS) — New service: `browse` (recommended)
- **Service**: `git-hosting/services/browse`
- **Why**: isolates git plumbing commands, caching, limits, and authz from `storage` (which focuses on Smart HTTP).
- **Inputs**:
  - `repoId` (preferred) or `{owner,name}` mapping resolved via storage mapping.
- **Env**:
  - `GIT_PROJECT_ROOT`
  - `GH_AUTH_BASE_URL`
  - optional: `REDIS_URL` for caching

### CZGIT-182-S2 (FS) — Endpoints (read-only)
- `GET /repos/:repoId/refs?type=heads|tags&cursor=&limit=`
- `GET /repos/:repoId/branches?cursor=&limit=` (wrapper over refs)
- `GET /repos/:repoId/tags?cursor=&limit=`
- `GET /repos/:repoId/commits?ref=&path=&cursor=&limit=`
- `GET /repos/:repoId/commit/:sha` (metadata + parents)
- `GET /repos/:repoId/diff/:sha` (or `GET /repos/:repoId/compare?base=&head=`)
- `GET /repos/:repoId/tree?ref=&path=`
- `GET /repos/:repoId/blob?ref=&path=` (returns content + detected language + size)
- `GET /repos/:repoId/raw?ref=&path=` (stream raw bytes)

### CZGIT-182-S3 (FS) — AuthZ model
- For each request:
  - If repo is PUBLIC: allow anonymous read.
  - Else require token (session -> PAT or internal flow) and call `gh-auth /authorize` with `repo.read`.
- **DoD**:
  - consistent 401 with `WWW-Authenticate` style for git endpoints remains unchanged.
  - UI endpoints return JSON errors `{ error: "unauthorized" }` and never leak internal paths.

### CZGIT-182-S4 (FS) — Output limits + pagination
- Limits:
  - blob max size for inline view (e.g. 1–5MB). Larger => offer raw only.
  - diff max size (e.g. 1–2MB). Larger => truncated with warning.
- Pagination:
  - branches/tags/commits must paginate.

Sidebar performance note:
- Tree endpoint should support an optional flag to skip expensive enrichment used only for table columns.
- Implemented as `withLastCommit=0` on `GET /by-name/:owner/:name/tree`.

### CZGIT-182-S5 (FS) — Tests
- Unit tests for:
  - ref parsing
  - pagination cursors
  - path normalization
- Integration smoke tests (local): browse endpoints on a sample repo.

---

## CZGIT-183 — Web API routes (Next.js) + caching

### CZGIT-183-S1 (FS) — Next.js internal API proxy for browse service
- **Paths** (example):
  - `apps/web/src/app/api/git-hosting/browse/[repoId]/tree/route.ts`
  - `.../blob/route.ts`, `.../commits/route.ts`, `.../refs/route.ts`
- **DoD**:
  - forward auth context from session
  - short cache policy for public repos (optional)

### CZGIT-183-S2 (FS) — Repo resolution
- Resolve `{owner,name}` to `repoId` via metadata/router mapping.
- Maintain correctness with aliases (rename/transfer): old URLs must still resolve.

---

## CZGIT-184 — Markdown/README rendering (safe)

### CZGIT-184-S1 (FS+UX) — Render README.md/README (case-insensitive)
- Detect candidate README files at repo root.
- Render via `remark`/`rehype` pipeline.
- **Security**: sanitize HTML; disallow inline scripts; safe links.

### CZGIT-184-S2 (UX) — Rich content parity
- Code blocks, tables, links, images (relative paths resolved to raw endpoint).

---

## CZGIT-185 — Permalinks + UX polish

### CZGIT-185-S1 (UX) — Permalink to exact commit
- Every page supports `?ref=<sha>`.
- “Copy permalink” button.

### CZGIT-185-S2 (UX) — Empty states + error states
- repo empty
- file not found
- large file / binary file handling

---

## CZGIT-186 — Hardening & Ops

### CZGIT-186-S1 (OPS) — Rate limiting for browse endpoints
- Separate budgets for anonymous vs authenticated.

### CZGIT-186-S2 (OPS) — Audit/telemetry
- Log read events at aggregate level (no content logging).
- Metrics: requests, latency buckets, error rates.
