# GitLab — Protect `main` + require CI

Status: DRAFT

Purpose: make “Done” enforceable by ensuring `main` cannot receive changes unless CI passes.

## Preconditions

- A GitLab pipeline exists and runs on merge requests.
- `.gitlab-ci.yml` defines the baseline gates (lint/typecheck/build + docs checks when applicable).

## Procedure

### 1) Protect `main`

In GitLab:

- Go to: **Settings → Repository → Protected branches**
- Protect the `main` branch.
- Set:
  - **Allowed to merge**: Maintainers (or the smallest group that can responsibly merge)
  - **Allowed to push**: No one (preferred) or Maintainers only

### 2) Require successful pipelines for merge requests

In GitLab:

- Go to: **Settings → Merge requests**
- Enable the equivalent of:
  - “Pipelines must succeed” / “Only allow merge if pipeline succeeds”
  - “Merge requests must be up-to-date” (recommended)

Exact wording varies by GitLab version/tier; the goal is:

- Any MR targeting `main` must have a green pipeline before merge.

### 3) Require approvals for kernel/docs governance (recommended)

- Configure approvals so that changes under `docs/kernel/**` and `docs/architecture/**` require at least 1 approval.
- If you use `CODEOWNERS`, set owners for these paths.

## Validation

- Create a trivial MR and confirm:
  - pipeline runs automatically
  - merge is blocked until the pipeline is green
  - protected branch rejects direct pushes (if configured)

## Failure modes

- **Pipeline is green but merge is still blocked**: check “MR must be up-to-date” and rebase/merge the target branch.
- **Pipelines don’t run**: verify `.gitlab-ci.yml` `workflow:rules` allow MR pipelines.
- **Jobs are skipped unexpectedly**: confirm `rules:changes` matches the edited paths.

## When CI cannot run (e.g. shared runner minutes exhausted)

Problem: GitLab may show an MR pipeline as failed/unverified even if no job actually executed.

Preferred outcome:

- Keep branch protection strict (require green pipelines), and attach a self-hosted runner so pipelines can execute without relying on shared runner minutes.

Temporary outcome (if you intentionally allow merging without a green pipeline):

- Treat the repository's local CI harness as required evidence.
- Require a passing run of `./scripts/ci-local.sh` (or a documented subset) and leave a short MR comment summarizing results.

Reference:

- CI baseline gates: [docs/roadmap/ci_baseline_gates.md](../roadmap/ci_baseline_gates.md)

## Rollback

- Temporarily relax protections (Maintainers only) if an emergency hotfix is required.
- Restore protections immediately after the hotfix merges.

## References

- CI baseline gates: [docs/roadmap/ci_baseline_gates.md](../roadmap/ci_baseline_gates.md)
- CI pipeline: [.gitlab-ci.yml](../../.gitlab-ci.yml)
