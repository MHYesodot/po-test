# Runbooks

This folder contains platform-owned operational runbooks.

Rules:

- Runbooks must be safe-by-default (explicit prerequisites, rollback steps).
- Every runbook should include a “Failure modes” section.

Start here:

- Docs governance: [docs/architecture/docs_governance.md](../architecture/docs_governance.md)
- Master plan: [docs/roadmap/master_work_plan_v5.md](../roadmap/master_work_plan_v5.md)
- GitLab branch protection + required CI: [docs/runbooks/gitlab_branch_protection_required_checks.md](gitlab_branch_protection_required_checks.md)

Git hosting:

- Cloudflare edge rules for `/git/*`: [docs/runbooks/cloudflare_git_edge_rules.md](cloudflare_git_edge_rules.md)
- RBAC smoke test (push revoke): [docs/runbooks/rbac_smoke_test.md](rbac_smoke_test.md)
- VS Code Git credentials (HTTPS + PAT): [docs/runbooks/vscode_git_credentials.md](vscode_git_credentials.md)
