"use client";

import { useEffect, useMemo, useState } from "react";

type AuditAction =
  | "PAT_CREATED"
  | "PAT_REVOKED"
  | "GRANT_UPSERTED"
  | "GRANT_REVOKED"
  | "REPO_CREATED"
  | "REPO_UPDATED"
  | "REPO_DELETED";

type AuditEvent = {
  id: string;
  userId: string;
  userHandle: string | null;
  actorUserId: string | null;
  actorUserHandle: string | null;
  action: AuditAction;
  repoId: string | null;
  patId: string | null;
  subjectUserId: string | null;
  subjectUserHandle: string | null;
  meta: unknown;
  createdAt: string;
};

type ListResponse =
  | { events: AuditEvent[]; nextCursor: string | null }
  | { error: string; details?: unknown };

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function isAuditAction(value: string): value is AuditAction {
  return (
    value === "PAT_CREATED" ||
    value === "PAT_REVOKED" ||
    value === "GRANT_UPSERTED" ||
    value === "GRANT_REVOKED" ||
    value === "REPO_CREATED" ||
    value === "REPO_UPDATED" ||
    value === "REPO_DELETED"
  );
}

function formatAction(action: AuditAction): string {
  switch (action) {
    case "PAT_CREATED":
      return "Token created";
    case "PAT_REVOKED":
      return "Token revoked";
    case "GRANT_UPSERTED":
      return "Repo access updated";
    case "GRANT_REVOKED":
      return "Repo access revoked";
    case "REPO_CREATED":
      return "Repo created";
    case "REPO_UPDATED":
      return "Repo updated";
    case "REPO_DELETED":
      return "Repo deleted";
    default:
      return action;
  }
}

function formatSummary(e: AuditEvent): string {
  if (e.action === "PAT_CREATED") {
    const meta = isRecord(e.meta) ? e.meta : null;
    const name = typeof meta?.name === "string" ? meta.name : null;
    const scopes = Array.isArray(meta?.scopes) ? (meta.scopes as unknown[]).map(String).join(", ") : null;
    return [name ? `“${name}”` : null, scopes ? `scopes: ${scopes}` : null].filter(Boolean).join(" • ");
  }
  if (e.action === "PAT_REVOKED") {
    const meta = isRecord(e.meta) ? e.meta : null;
    const name = typeof meta?.name === "string" ? meta.name : null;
    return name ? `“${name}”` : e.patId ? `id: ${e.patId}` : "";
  }
  if (e.action === "GRANT_UPSERTED") {
    const meta = isRecord(e.meta) ? e.meta : null;
    const beforeRole = meta?.beforeRole ? String(meta.beforeRole) : null;
    const role = meta?.role ? String(meta.role) : null;
    const subject = e.subjectUserHandle ?? e.subjectUserId;
    return [
      subject ? `member: ${subject}` : null,
      e.repoId ? `repo: ${e.repoId}` : null,
      role ? (beforeRole ? `${beforeRole} → ${role}` : `role: ${role}`) : null,
    ]
      .filter(Boolean)
      .join(" • ");
  }
  if (e.action === "GRANT_REVOKED") {
    const meta = isRecord(e.meta) ? e.meta : null;
    const role = meta?.role ? String(meta.role) : null;
    const subject = e.subjectUserHandle ?? e.subjectUserId;
    return [subject ? `member: ${subject}` : null, e.repoId ? `repo: ${e.repoId}` : null, role ? `role: ${role}` : null]
      .filter(Boolean)
      .join(" • ");
  }

  if (e.action === "REPO_CREATED") {
    const meta = isRecord(e.meta) ? e.meta : null;
    const ownerHandle = typeof meta?.ownerHandle === "string" ? meta.ownerHandle : null;
    const name = typeof meta?.name === "string" ? meta.name : null;
    const visibility = typeof meta?.visibility === "string" ? meta.visibility : null;
    return [ownerHandle && name ? `${ownerHandle}/${name}` : name ? `name: ${name}` : null, visibility ? `visibility: ${visibility}` : null]
      .filter(Boolean)
      .join(" • ");
  }

  if (e.action === "REPO_UPDATED") {
    const meta = isRecord(e.meta) ? e.meta : null;
    const before = isRecord(meta?.before) ? (meta?.before as Record<string, unknown>) : null;
    const after = isRecord(meta?.after) ? (meta?.after as Record<string, unknown>) : null;
    const parts: string[] = [];

    const beforeName = typeof before?.name === "string" ? (before.name as string) : null;
    const afterName = typeof after?.name === "string" ? (after.name as string) : null;
    if (beforeName && afterName && beforeName !== afterName) parts.push(`name: ${beforeName} → ${afterName}`);
    else if (afterName) parts.push(`name: ${afterName}`);

    const beforeVis = typeof before?.visibility === "string" ? (before.visibility as string) : null;
    const afterVis = typeof after?.visibility === "string" ? (after.visibility as string) : null;
    if (beforeVis && afterVis && beforeVis !== afterVis) parts.push(`visibility: ${beforeVis} → ${afterVis}`);
    else if (afterVis) parts.push(`visibility: ${afterVis}`);

    const beforeBranch = typeof before?.defaultBranch === "string" ? (before.defaultBranch as string) : null;
    const afterBranch = typeof after?.defaultBranch === "string" ? (after.defaultBranch as string) : null;
    if (beforeBranch && afterBranch && beforeBranch !== afterBranch) parts.push(`defaultBranch: ${beforeBranch} → ${afterBranch}`);
    else if (afterBranch) parts.push(`defaultBranch: ${afterBranch}`);

    return [e.repoId ? `repo: ${e.repoId}` : null, parts.length ? parts.join(" • ") : null].filter(Boolean).join(" • ");
  }

  if (e.action === "REPO_DELETED") {
    const meta = isRecord(e.meta) ? e.meta : null;
    const name = typeof meta?.name === "string" ? meta.name : null;
    const visibility = typeof meta?.visibility === "string" ? meta.visibility : null;
    return [e.repoId ? `repo: ${e.repoId}` : null, name ? `name: ${name}` : null, visibility ? `visibility: ${visibility}` : null]
      .filter(Boolean)
      .join(" • ");
  }
  return "";
}

export function SecurityActivityPanel() {
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [action, setAction] = useState<"all" | AuditAction>("all");
  const [events, setEvents] = useState<AuditEvent[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);

  const queryString = useMemo(() => {
    const qs = new URLSearchParams();
    qs.set("limit", "50");
    if (action !== "all") qs.set("action", action);
    return qs.toString();
  }, [action]);

  async function refresh() {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/git-hosting/audit?${queryString}`, { method: "GET" });
      const data = (await res.json()) as ListResponse;
      if (!res.ok || "error" in data) {
        setError("Failed to load security activity");
        setEvents([]);
        setNextCursor(null);
        return;
      }
      setEvents(data.events);
      setNextCursor(data.nextCursor);
    } catch {
      setError("Failed to load security activity");
      setEvents([]);
      setNextCursor(null);
    } finally {
      setLoading(false);
    }
  }

  async function loadMore() {
    if (!nextCursor) return;
    setLoadingMore(true);
    setError(null);
    try {
      const qs = new URLSearchParams(queryString);
      qs.set("cursor", nextCursor);
      const res = await fetch(`/api/git-hosting/audit?${qs.toString()}`, { method: "GET" });
      const data = (await res.json()) as ListResponse;
      if (!res.ok || "error" in data) {
        setError("Failed to load more");
        return;
      }
      setEvents((prev) => [...prev, ...data.events]);
      setNextCursor(data.nextCursor);
    } catch {
      setError("Failed to load more");
    } finally {
      setLoadingMore(false);
    }
  }

  useEffect(() => {
    void refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queryString]);

  return (
    <div className="space-y-4">
      <div className="rounded-lg border border-border/60 bg-card p-4">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div>
            <div className="text-lg font-semibold">Security activity</div>
            <div className="text-sm text-muted-foreground">Recent changes to your tokens and repo access.</div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              className="ui-select"
              value={action}
              onChange={(e) => {
                const value = e.target.value;
                if (value === "all") setAction("all");
                else if (isAuditAction(value)) setAction(value);
              }}
            >
              <option value="all">All</option>
              <option value="PAT_CREATED">Token created</option>
              <option value="PAT_REVOKED">Token revoked</option>
              <option value="GRANT_UPSERTED">Repo access updated</option>
              <option value="GRANT_REVOKED">Repo access revoked</option>
              <option value="REPO_CREATED">Repo created</option>
              <option value="REPO_UPDATED">Repo updated</option>
              <option value="REPO_DELETED">Repo deleted</option>
            </select>
            <button className="ui-button" onClick={refresh} disabled={loading}>
              Refresh
            </button>
          </div>
        </div>

        {loading ? <div className="mt-3 text-sm text-muted-foreground">Loading…</div> : null}
        {error ? <div className="mt-3 text-sm text-red-600">{error}</div> : null}

        {!loading && !error && events.length === 0 ? (
          <div className="mt-3 text-sm text-muted-foreground">No recent activity.</div>
        ) : null}

        {!loading && events.length > 0 ? (
          <ul className="mt-3 space-y-2">
            {events.map((e) => {
              const summary = formatSummary(e);
              return (
                <li key={e.id} className="rounded-md border border-border/60 bg-background px-3 py-2">
                  <div className="flex flex-col justify-between gap-1 sm:flex-row sm:items-center">
                    <div className="font-medium">{formatAction(e.action)}</div>
                    <div className="text-xs text-muted-foreground">{new Date(e.createdAt).toLocaleString()}</div>
                  </div>

                  {summary ? <div className="mt-1 text-xs text-muted-foreground">{summary}</div> : null}

                  {e.actorUserHandle ? (
                    <div className="mt-1 text-xs text-muted-foreground">actor: {e.actorUserHandle}</div>
                  ) : null}
                </li>
              );
            })}
          </ul>
        ) : null}

        {nextCursor ? (
          <div className="mt-3">
            <button className="ui-btn ui-btn-secondary px-4" onClick={loadMore} disabled={loadingMore}>
              {loadingMore ? "Loading…" : "Load more"}
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );
}
