"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "@/lib/toast";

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
  ip: string | null;
  userAgent: string | null;
  meta: unknown;
  createdAt: string;
};

type ListResponse =
  | { events: AuditEvent[]; nextCursor: string | null }
  | { error: string; details?: unknown };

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

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function formatAction(action: AuditAction): string {
  switch (action) {
    case "PAT_CREATED":
      return "PAT created";
    case "PAT_REVOKED":
      return "PAT revoked";
    case "GRANT_UPSERTED":
      return "Grant upserted";
    case "GRANT_REVOKED":
      return "Grant revoked";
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

function summarizeMeta(action: AuditAction, meta: unknown): string {
  const m = isRecord(meta) ? meta : null;
  if (!m) return "";

  if (action === "PAT_CREATED") {
    const name = typeof m.name === "string" ? m.name : null;
    const scopes = Array.isArray(m.scopes) ? (m.scopes as unknown[]).map(String).join(", ") : null;
    const expiresAt = typeof m.expiresAt === "string" ? m.expiresAt : null;
    return [name ? `name: ${name}` : null, scopes ? `scopes: ${scopes}` : null, expiresAt ? `expiresAt: ${expiresAt}` : null]
      .filter(Boolean)
      .join(" • ");
  }

  if (action === "PAT_REVOKED") {
    const name = typeof m.name === "string" ? m.name : null;
    const scopes = Array.isArray(m.scopes) ? (m.scopes as unknown[]).map(String).join(", ") : null;
    return [name ? `name: ${name}` : null, scopes ? `scopes: ${scopes}` : null].filter(Boolean).join(" • ");
  }

  if (action === "GRANT_UPSERTED") {
    const beforeRole = m.beforeRole ? String(m.beforeRole) : null;
    const role = m.role ? String(m.role) : null;
    return [beforeRole && role ? `${beforeRole} → ${role}` : role ? `role: ${role}` : null].filter(Boolean).join(" • ");
  }

  if (action === "GRANT_REVOKED") {
    const role = m.role ? String(m.role) : null;
    return role ? `role: ${role}` : "";
  }

  if (action === "REPO_CREATED") {
    const ownerHandle = typeof m.ownerHandle === "string" ? m.ownerHandle : null;
    const name = typeof m.name === "string" ? m.name : null;
    const visibility = typeof m.visibility === "string" ? m.visibility : null;
    return [ownerHandle && name ? `${ownerHandle}/${name}` : name ? `name: ${name}` : null, visibility ? `visibility: ${visibility}` : null]
      .filter(Boolean)
      .join(" • ");
  }

  if (action === "REPO_UPDATED") {
    const before = isRecord(m.before) ? m.before : null;
    const after = isRecord(m.after) ? m.after : null;
    const parts: string[] = [];

    const beforeName = typeof before?.name === "string" ? before.name : null;
    const afterName = typeof after?.name === "string" ? after.name : null;
    if (beforeName && afterName && beforeName !== afterName) parts.push(`name: ${beforeName} → ${afterName}`);
    else if (afterName) parts.push(`name: ${afterName}`);

    const beforeVis = typeof before?.visibility === "string" ? before.visibility : null;
    const afterVis = typeof after?.visibility === "string" ? after.visibility : null;
    if (beforeVis && afterVis && beforeVis !== afterVis) parts.push(`visibility: ${beforeVis} → ${afterVis}`);
    else if (afterVis) parts.push(`visibility: ${afterVis}`);

    const beforeBranch = typeof before?.defaultBranch === "string" ? before.defaultBranch : null;
    const afterBranch = typeof after?.defaultBranch === "string" ? after.defaultBranch : null;
    if (beforeBranch && afterBranch && beforeBranch !== afterBranch) parts.push(`defaultBranch: ${beforeBranch} → ${afterBranch}`);
    else if (afterBranch) parts.push(`defaultBranch: ${afterBranch}`);

    return parts.join(" • ");
  }

  if (action === "REPO_DELETED") {
    const name = typeof m.name === "string" ? m.name : null;
    const visibility = typeof m.visibility === "string" ? m.visibility : null;
    return [name ? `name: ${name}` : null, visibility ? `visibility: ${visibility}` : null].filter(Boolean).join(" • ");
  }

  return "";
}

function formatDateTimeLocal(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function AdminAuditPanel() {
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const scrollRef = useRef<HTMLDivElement | null>(null);
  const topScrollRef = useRef<HTMLDivElement | null>(null);
  const topSpacerRef = useRef<HTMLDivElement | null>(null);
  const tableRef = useRef<HTMLTableElement | null>(null);
  const syncingScrollRef = useRef<"top" | "main" | null>(null);

  const [hasHorizontalOverflow, setHasHorizontalOverflow] = useState(false);

  const [events, setEvents] = useState<AuditEvent[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);

  // Filters
  const [action, setAction] = useState<"all" | AuditAction>("all");
  const [userId, setUserId] = useState<string>("");
  const [userHandle, setUserHandle] = useState<string>("");
  const [actorUserId, setActorUserId] = useState<string>("");
  const [actorUserHandle, setActorUserHandle] = useState<string>("");
  const [repoId, setRepoId] = useState<string>("");
  const [subjectUserId, setSubjectUserId] = useState<string>("");
  const [subjectUserHandle, setSubjectUserHandle] = useState<string>("");
  const [fromLocal, setFromLocal] = useState<string>("");
  const [toLocal, setToLocal] = useState<string>("");

  // Export options
  const [exportMaxRows, setExportMaxRows] = useState<number>(50000);
  const [exporting, setExporting] = useState(false);

  // Controlled apply (prevents refetch on each keystroke)
  const [appliedKey, setAppliedKey] = useState(0);
  const [appliedQueryString, setAppliedQueryString] = useState(() => {
    const qs = new URLSearchParams();
    qs.set("limit", "50");
    return qs.toString();
  });

  const queryString = useMemo(() => {
    const qs = new URLSearchParams();
    qs.set("limit", "50");
    if (action !== "all") qs.set("action", action);
    if (userId.trim()) qs.set("userId", userId.trim());
    if (userHandle.trim()) qs.set("userHandle", userHandle.trim());
    if (actorUserId.trim()) qs.set("actorUserId", actorUserId.trim());
    if (actorUserHandle.trim()) qs.set("actorUserHandle", actorUserHandle.trim());
    if (repoId.trim()) qs.set("repoId", repoId.trim());
    if (subjectUserId.trim()) qs.set("subjectUserId", subjectUserId.trim());
    if (subjectUserHandle.trim()) qs.set("subjectUserHandle", subjectUserHandle.trim());

    // Next.js proxy expects RFC3339; datetime-local gives no timezone.
    if (fromLocal.trim()) {
      const d = new Date(fromLocal.trim());
      if (!Number.isNaN(d.getTime())) qs.set("from", d.toISOString());
    }
    if (toLocal.trim()) {
      const d = new Date(toLocal.trim());
      if (!Number.isNaN(d.getTime())) qs.set("to", d.toISOString());
    }
    return qs.toString();
  }, [action, actorUserHandle, actorUserId, fromLocal, repoId, subjectUserHandle, subjectUserId, toLocal, userHandle, userId]);

  async function refresh() {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/git-hosting/audit/admin?${appliedQueryString}`, { method: "GET" });
      const data = (await res.json()) as ListResponse;
      if (!res.ok || "error" in data) {
        setError("Failed to load audit events");
        setEvents([]);
        setNextCursor(null);
        return;
      }
      setEvents(data.events);
      setNextCursor(data.nextCursor);
    } catch {
      setError("Failed to load audit events");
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
      const qs = new URLSearchParams(appliedQueryString);
      qs.set("cursor", nextCursor);
      const res = await fetch(`/api/git-hosting/audit/admin?${qs.toString()}`, { method: "GET" });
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
  }, [appliedKey]);

  useEffect(() => {
    const mainEl = scrollRef.current;
    const spacerEl = topSpacerRef.current;
    const tableEl = tableRef.current;
    if (!mainEl || !spacerEl || !tableEl) return;

    const syncSpacerWidth = () => {
      const width = tableEl.scrollWidth;
      spacerEl.style.width = `${width}px`;
      setHasHorizontalOverflow(width > mainEl.clientWidth + 1);
    };

    syncSpacerWidth();
    const ro = new ResizeObserver(() => syncSpacerWidth());
    ro.observe(tableEl);
    ro.observe(mainEl);

    window.addEventListener("resize", syncSpacerWidth);

    return () => {
      ro.disconnect();
      window.removeEventListener("resize", syncSpacerWidth);
    };
  }, [events.length]);

  useEffect(() => {
    const topEl = topScrollRef.current;
    const mainEl = scrollRef.current;
    if (!topEl || !mainEl) return;

    const onTopScroll = () => {
      if (syncingScrollRef.current === "main") return;
      syncingScrollRef.current = "top";
      mainEl.scrollLeft = topEl.scrollLeft;
      syncingScrollRef.current = null;
    };

    const onMainScroll = () => {
      if (syncingScrollRef.current === "top") return;
      syncingScrollRef.current = "main";
      topEl.scrollLeft = mainEl.scrollLeft;
      syncingScrollRef.current = null;
    };

    topEl.addEventListener("scroll", onTopScroll, { passive: true });
    mainEl.addEventListener("scroll", onMainScroll, { passive: true });

    return () => {
      topEl.removeEventListener("scroll", onTopScroll);
      mainEl.removeEventListener("scroll", onMainScroll);
    };
  }, [hasHorizontalOverflow]);

  function downloadJsonl() {
    if (exporting) return;
    setExporting(true);
    toast("Starting JSONL download…", "info");

    const qs = new URLSearchParams(appliedQueryString);
    qs.delete("limit");
    qs.delete("cursor");
    qs.set("maxRows", String(exportMaxRows));

    const url = `/api/git-hosting/audit/admin/export?${qs.toString()}`;
    try {
      const iframeId = "audit_export_download_iframe";
      let iframe = document.getElementById(iframeId) as HTMLIFrameElement | null;
      if (!iframe) {
        iframe = document.createElement("iframe");
        iframe.id = iframeId;
        iframe.style.display = "none";
        iframe.style.width = "0";
        iframe.style.height = "0";
        iframe.setAttribute("aria-hidden", "true");
        document.body.appendChild(iframe);
      }
      iframe.src = url;

      // No reliable browser signal for download completion; best-effort UX.
      window.setTimeout(() => toast("Download started", "success"), 900);
    } catch {
      toast("Failed to start download", "error");
    } finally {
      window.setTimeout(() => setExporting(false), 1500);
    }
  }

  function applyPreset(hoursBack: number) {
    const now = new Date();
    const from = new Date(now.getTime() - hoursBack * 60 * 60 * 1000);
    setFromLocal(formatDateTimeLocal(from));
    setToLocal(formatDateTimeLocal(now));
  }

  return (
    <div className="space-y-4">
      <div className="rounded-lg border border-border/60 bg-card p-4">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div>
            <div className="text-lg font-semibold">Audit log (admin)</div>
            <div className="text-sm text-muted-foreground">Global view across users, repos, tokens, and grants.</div>
          </div>
          <div className="flex items-center gap-2">
            <button
              className="ui-btn ui-btn-primary px-4"
              onClick={() => {
                setAppliedQueryString(queryString);
                setAppliedKey((k) => k + 1);
              }}
              disabled={loading}
            >
              Apply filters
            </button>
            <button className="ui-button" onClick={refresh} disabled={loading}>
              Refresh
            </button>
            <button className="ui-btn ui-btn-secondary px-4" onClick={downloadJsonl} disabled={loading || exporting}>
              {exporting ? "Preparing…" : "Download JSONL"}
            </button>
          </div>
        </div>

        <div className="mt-4 grid gap-2 sm:grid-cols-2">
          <label className="block">
            <div className="text-xs text-muted-foreground">Action</div>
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
              <option value="PAT_CREATED">PAT_CREATED</option>
              <option value="PAT_REVOKED">PAT_REVOKED</option>
              <option value="GRANT_UPSERTED">GRANT_UPSERTED</option>
              <option value="GRANT_REVOKED">GRANT_REVOKED</option>
              <option value="REPO_CREATED">REPO_CREATED</option>
              <option value="REPO_UPDATED">REPO_UPDATED</option>
              <option value="REPO_DELETED">REPO_DELETED</option>
            </select>
          </label>

          <label className="block">
            <div className="text-xs text-muted-foreground">Repo ID</div>
            <input className="ui-input" value={repoId} onChange={(e) => setRepoId(e.target.value)} placeholder="repoId" />
          </label>

          <label className="block">
            <div className="text-xs text-muted-foreground">User ID</div>
            <input className="ui-input" value={userId} onChange={(e) => setUserId(e.target.value)} placeholder="userId" />
          </label>

          <label className="block">
            <div className="text-xs text-muted-foreground">User handle (contains)</div>
            <input className="ui-input" value={userHandle} onChange={(e) => setUserHandle(e.target.value)} placeholder="e.g. michael" />
          </label>

          <label className="block">
            <div className="text-xs text-muted-foreground">Actor user ID</div>
            <input className="ui-input" value={actorUserId} onChange={(e) => setActorUserId(e.target.value)} placeholder="actorUserId" />
          </label>

          <label className="block">
            <div className="text-xs text-muted-foreground">Actor handle (contains)</div>
            <input
              className="ui-input"
              value={actorUserHandle}
              onChange={(e) => setActorUserHandle(e.target.value)}
              placeholder="e.g. admin"
            />
          </label>

          <label className="block">
            <div className="text-xs text-muted-foreground">Subject user ID</div>
            <input className="ui-input" value={subjectUserId} onChange={(e) => setSubjectUserId(e.target.value)} placeholder="subjectUserId" />
          </label>

          <label className="block">
            <div className="text-xs text-muted-foreground">Subject handle (contains)</div>
            <input
              className="ui-input"
              value={subjectUserHandle}
              onChange={(e) => setSubjectUserHandle(e.target.value)}
              placeholder="e.g. alice"
            />
          </label>

          <label className="block">
            <div className="text-xs text-muted-foreground">From</div>
            <input className="ui-input" type="datetime-local" value={fromLocal} onChange={(e) => setFromLocal(e.target.value)} />
          </label>

          <label className="block">
            <div className="text-xs text-muted-foreground">To</div>
            <input className="ui-input" type="datetime-local" value={toLocal} onChange={(e) => setToLocal(e.target.value)} />
          </label>

          <div className="flex items-end gap-2">
            <button type="button" className="ui-btn ui-btn-secondary px-3" onClick={() => applyPreset(24)}>
              Last 24h
            </button>
            <button type="button" className="ui-btn ui-btn-secondary px-3" onClick={() => applyPreset(24 * 7)}>
              Last 7d
            </button>
            <button type="button" className="ui-btn ui-btn-secondary px-3" onClick={() => applyPreset(24 * 30)}>
              Last 30d
            </button>
          </div>

          <label className="block">
            <div className="text-xs text-muted-foreground">Export max rows</div>
            <select className="ui-select" value={String(exportMaxRows)} onChange={(e) => setExportMaxRows(Number(e.target.value))}>
              <option value="10000">10,000</option>
              <option value="50000">50,000</option>
              <option value="100000">100,000</option>
            </select>
          </label>
        </div>

        {loading ? <div className="mt-3 text-sm text-muted-foreground">Loading…</div> : null}
        {error ? <div className="mt-3 text-sm text-red-600">{error}</div> : null}

        {!loading && !error && events.length === 0 ? (
          <div className="mt-3 text-sm text-muted-foreground">No matching events.</div>
        ) : null}

        {!loading && events.length > 0 ? (
          <div className="mt-4">
            <div
              ref={topScrollRef}
              className={
                hasHorizontalOverflow
                  ? "overflow-x-auto overflow-y-hidden rounded-md border border-border/60 bg-background"
                  : "h-0 overflow-hidden border-0"
              }
              aria-label="Horizontal scroll"
            >
              <div ref={topSpacerRef} className={hasHorizontalOverflow ? "h-5" : "h-0"} />
            </div>

            <div ref={scrollRef} className="mt-2 max-h-[70vh] overflow-auto rounded-md border border-border/60 bg-background">
              <table ref={tableRef} className="w-full text-sm">
              <thead className="sticky top-0 z-10 bg-background text-left text-xs text-muted-foreground">
                <tr>
                  <th className="py-2 pr-4">Time</th>
                  <th className="py-2 pr-4">Action</th>
                  <th className="py-2 pr-4">User</th>
                  <th className="py-2 pr-4">Actor</th>
                  <th className="py-2 pr-4">Repo</th>
                  <th className="py-2 pr-4">Summary</th>
                </tr>
              </thead>
              <tbody>
                {events.map((e) => {
                  const summary = summarizeMeta(e.action, e.meta);
                  const user = e.userHandle ?? e.userId;
                  const actor = e.actorUserHandle ?? e.actorUserId ?? "—";
                  return (
                    <tr key={e.id} className="border-t border-border/60 align-top">
                      <td className="py-2 pr-4 whitespace-nowrap text-xs text-muted-foreground">{new Date(e.createdAt).toLocaleString()}</td>
                      <td className="py-2 pr-4 whitespace-nowrap font-medium">{formatAction(e.action)}</td>
                      <td className="py-2 pr-4 whitespace-nowrap">{user}</td>
                      <td className="py-2 pr-4 whitespace-nowrap">{actor}</td>
                      <td className="py-2 pr-4 whitespace-nowrap">{e.repoId ?? "—"}</td>
                      <td className="py-2 pr-4">
                        <div className="text-xs text-muted-foreground">{summary || "—"}</div>
                        <details className="mt-1">
                          <summary className="cursor-pointer text-xs text-muted-foreground">details</summary>
                          <pre className="mt-2 max-w-[900px] overflow-auto rounded-md border border-border/60 bg-background p-2 text-[11px] leading-snug">
{JSON.stringify(
  {
    id: e.id,
    userId: e.userId,
    userHandle: e.userHandle,
    actorUserId: e.actorUserId,
    actorUserHandle: e.actorUserHandle,
    action: e.action,
    repoId: e.repoId,
    patId: e.patId,
    subjectUserId: e.subjectUserId,
    subjectUserHandle: e.subjectUserHandle,
    ip: e.ip,
    userAgent: e.userAgent,
    meta: e.meta,
    createdAt: e.createdAt,
  },
  null,
  2,
)}
                          </pre>
                        </details>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          </div>
        ) : null}

        {nextCursor ? (
          <div className="mt-4">
            <button className="ui-btn ui-btn-secondary px-4" onClick={loadMore} disabled={loadingMore}>
              {loadingMore ? "Loading…" : "Load more"}
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );
}
