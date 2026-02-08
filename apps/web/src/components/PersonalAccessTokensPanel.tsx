"use client";

import { useEffect, useMemo, useState } from "react";

import { toast } from "@/lib/toast";

type Scope = "REPO_READ" | "REPO_WRITE" | "REPO_ADMIN";

type Pat = {
  id: string;
  name: string;
  scopes: Scope[];
  createdAt: string;
  lastUsedAt: string | null;
  expiresAt: string | null;
  revokedAt: string | null;
};

type ListResponse = { pats: Pat[] } | { error: string };

type CreateResponse =
  | { token: string; pat: Pat }
  | { error: string };

type ExpiryPreset = "never" | "7d" | "30d" | "90d" | "custom";

function isExpiryPreset(value: string): value is ExpiryPreset {
  return value === "never" || value === "7d" || value === "30d" || value === "90d" || value === "custom";
}

export function PersonalAccessTokensPanel() {
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [revoking, setRevoking] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [pats, setPats] = useState<Pat[]>([]);
  const [newName, setNewName] = useState("Codeza Git");
  const [newToken, setNewToken] = useState<string | null>(null);

  const [newScopes, setNewScopes] = useState<Scope[]>(["REPO_READ"]);
  const [expiryPreset, setExpiryPreset] = useState<ExpiryPreset>("never");
  const [customExpiryDate, setCustomExpiryDate] = useState<string>("");

  const activeCount = useMemo(() => {
    const now = Date.now();
    return pats.filter((p) => {
      if (p.revokedAt) return false;
      if (p.expiresAt && new Date(p.expiresAt).getTime() <= now) return false;
      return true;
    }).length;
  }, [pats]);

  const newExpiresAt = useMemo(() => {
    if (expiryPreset === "never") return undefined;
    const now = Date.now();
    if (expiryPreset === "7d") return new Date(now + 7 * 24 * 60 * 60 * 1000).toISOString();
    if (expiryPreset === "30d") return new Date(now + 30 * 24 * 60 * 60 * 1000).toISOString();
    if (expiryPreset === "90d") return new Date(now + 90 * 24 * 60 * 60 * 1000).toISOString();

    // custom
    const d = customExpiryDate.trim();
    if (!d) return undefined;
    // date input returns YYYY-MM-DD; convert to an RFC3339 datetime.
    const asIso = new Date(`${d}T23:59:59.999Z`).toISOString();
    return asIso;
  }, [customExpiryDate, expiryPreset]);

  const canCreate = useMemo(() => {
    if (!newName.trim()) return false;
    if (creating) return false;
    if (!newScopes || newScopes.length === 0) return false;
    if (expiryPreset === "custom" && !customExpiryDate.trim()) return false;
    return true;
  }, [creating, customExpiryDate, expiryPreset, newName, newScopes]);

  function toggleScope(scope: Scope) {
    setNewScopes((prev) => {
      const set = new Set(prev);
      if (set.has(scope)) set.delete(scope);
      else set.add(scope);
      return Array.from(set);
    });
  }

  function getPatStatus(p: Pat): { label: "Active" | "Expired" | "Revoked"; kind: "ok" | "warn" | "bad" } {
    if (p.revokedAt) return { label: "Revoked", kind: "bad" };
    if (p.expiresAt && new Date(p.expiresAt).getTime() <= Date.now()) return { label: "Expired", kind: "warn" };
    return { label: "Active", kind: "ok" };
  }

  async function refresh() {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/git-hosting/pats", { method: "GET" });
      const data = (await res.json()) as ListResponse;
      if (!res.ok || "error" in data) {
        setError("Failed to load tokens");
        setPats([]);
        return;
      }
      setPats(data.pats);
    } catch {
      setError("Failed to load tokens");
      setPats([]);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void refresh();
  }, []);

  async function create() {
    setCreating(true);
    setError(null);
    setNewToken(null);

    try {
      const res = await fetch("/api/git-hosting/pats", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: newName, scopes: newScopes, expiresAt: newExpiresAt }),
      });
      const data = (await res.json()) as CreateResponse;
      if (!res.ok || "error" in data) {
        setError("Failed to create token");
        return;
      }

      setNewToken(data.token);
      toast("Token created (copy it now)", "success");
      await refresh();
    } catch {
      setError("Failed to create token");
    } finally {
      setCreating(false);
    }
  }

  async function revoke(id: string) {
    setRevoking(id);
    setError(null);
    try {
      const res = await fetch(`/api/git-hosting/pats/${encodeURIComponent(id)}/revoke`, { method: "POST" });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || data.error) {
        setError("Failed to revoke token");
        return;
      }
      toast("Token revoked", "success");
      await refresh();
    } catch {
      setError("Failed to revoke token");
    } finally {
      setRevoking(null);
    }
  }

  async function copy() {
    if (!newToken) return;
    try {
      await navigator.clipboard.writeText(newToken);
      toast("Copied", "success");
    } catch {
      // ignore
    }
  }

  return (
    <div className="space-y-4">
      <div className="rounded-lg border border-border/60 bg-card p-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <div className="text-lg font-semibold">Personal access tokens</div>
            <div className="text-sm text-muted-foreground">Use these as the Git HTTPS password (like GitHub/GitLab PATs).</div>
          </div>
          <div className="text-sm text-muted-foreground">active: {activeCount}</div>
        </div>

        <div className="mt-4 grid gap-2">
          <label className="block">
            <div className="text-sm">Name</div>
            <input className="ui-input" value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="e.g. Laptop" />
          </label>

          <div className="grid gap-2 rounded-md border border-border/60 bg-background p-3">
            <div className="flex items-center justify-between gap-3">
              <div>
                <div className="text-sm font-medium">Scopes</div>
                <div className="text-xs text-muted-foreground">Pick the minimum needed (like GitHub/GitLab).</div>
              </div>
              <div className="text-xs text-muted-foreground">selected: {newScopes.length}</div>
            </div>

            <div className="grid gap-1">
              <label className="flex items-start gap-2 text-sm">
                <input
                  type="checkbox"
                  className="mt-1"
                  checked={newScopes.includes("REPO_READ")}
                  onChange={() => toggleScope("REPO_READ")}
                />
                <span>
                  <span className="font-medium">REPO_READ</span>
                  <span className="block text-xs text-muted-foreground">Clone/fetch/pull.</span>
                </span>
              </label>
              <label className="flex items-start gap-2 text-sm">
                <input
                  type="checkbox"
                  className="mt-1"
                  checked={newScopes.includes("REPO_WRITE")}
                  onChange={() => toggleScope("REPO_WRITE")}
                />
                <span>
                  <span className="font-medium">REPO_WRITE</span>
                  <span className="block text-xs text-muted-foreground">Push (git-receive-pack) and read.</span>
                </span>
              </label>
              <label className="flex items-start gap-2 text-sm">
                <input
                  type="checkbox"
                  className="mt-1"
                  checked={newScopes.includes("REPO_ADMIN")}
                  onChange={() => toggleScope("REPO_ADMIN")}
                />
                <span>
                  <span className="font-medium">REPO_ADMIN</span>
                  <span className="block text-xs text-muted-foreground">Admin actions (future: members/settings).</span>
                </span>
              </label>
            </div>

            {newScopes.length === 0 ? <div className="text-xs text-red-600">Select at least one scope.</div> : null}
          </div>

          <div className="grid gap-2 rounded-md border border-border/60 bg-background p-3">
            <div className="text-sm font-medium">Expiration</div>
            <div className="grid gap-2 sm:grid-cols-2">
              <label className="block">
                <div className="text-xs text-muted-foreground">Preset</div>
                <select
                  className="ui-select"
                  value={expiryPreset}
                  onChange={(e) => {
                    const v = e.target.value;
                    if (isExpiryPreset(v)) setExpiryPreset(v);
                  }}
                >
                  <option value="never">Never</option>
                  <option value="7d">7 days</option>
                  <option value="30d">30 days</option>
                  <option value="90d">90 days</option>
                  <option value="custom">Custom date</option>
                </select>
              </label>

              <label className="block">
                <div className="text-xs text-muted-foreground">Custom</div>
                <input
                  type="date"
                  className="ui-input"
                  value={customExpiryDate}
                  onChange={(e) => setCustomExpiryDate(e.target.value)}
                  disabled={expiryPreset !== "custom"}
                />
              </label>
            </div>

            <div className="text-xs text-muted-foreground">
              {newExpiresAt ? `expires: ${new Date(newExpiresAt).toLocaleString()}` : "expires: never"}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button className="ui-btn ui-btn-primary px-4" onClick={create} disabled={!canCreate}>
              {creating ? "Creating…" : "Create token"}
            </button>
            <button className="ui-button" onClick={refresh} disabled={loading}>
              Refresh
            </button>
            <div className="text-xs text-muted-foreground">scopes: {newScopes.join(", ")}</div>
          </div>

          {newToken ? (
            <div className="mt-2 rounded-md border border-border/60 bg-background px-3 py-2">
              <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Token (shown once)</div>
              <div className="mt-2 break-all font-mono text-xs">{newToken}</div>
              <div className="mt-2 flex items-center gap-2">
                <button className="ui-button" onClick={copy}>
                  Copy
                </button>
              </div>
            </div>
          ) : null}

          {error ? <div className="mt-2 text-sm text-red-600">{error}</div> : null}
        </div>
      </div>

      <div className="rounded-lg border border-border/60 bg-card p-4">
        <div className="font-semibold">Your tokens</div>
        {loading ? <div className="mt-2 text-sm text-muted-foreground">Loading…</div> : null}

        {!loading && pats.length === 0 ? <div className="mt-2 text-sm text-muted-foreground">No tokens yet.</div> : null}

        {!loading && pats.length > 0 ? (
          <ul className="mt-3 space-y-2">
            {pats.map((p) => (
              <li key={p.id} className="rounded-md border border-border/60 bg-background px-3 py-2">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="font-medium">{p.name}</div>
                      {(() => {
                        const s = getPatStatus(p);
                        const cls =
                          s.kind === "ok"
                            ? "border border-border/60 bg-muted px-2 py-0.5 text-xs text-muted-foreground rounded-full"
                            : s.kind === "warn"
                              ? "rounded-full border border-amber-500/20 bg-amber-500/10 px-2 py-0.5 text-xs text-amber-700 dark:text-amber-400"
                              : "rounded-full border border-red-500/20 bg-red-500/10 px-2 py-0.5 text-xs text-red-700 dark:text-red-400";
                        return <span className={cls}>{s.label}</span>;
                      })()}
                    </div>
                    <div className="text-xs text-muted-foreground">
                      scopes: {p.scopes.join(", ")} • created: {new Date(p.createdAt).toLocaleString()}
                      {p.expiresAt ? ` • expires: ${new Date(p.expiresAt).toLocaleString()}` : ""}
                      {p.lastUsedAt ? ` • last used: ${new Date(p.lastUsedAt).toLocaleString()}` : ""}
                    </div>
                  </div>

                  {p.revokedAt ? (
                    <div className="text-xs text-muted-foreground">revoked</div>
                  ) : (
                    <button className="ui-button" onClick={() => revoke(p.id)} disabled={revoking === p.id}>
                      {revoking === p.id ? "Revoking…" : "Revoke"}
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        ) : null}
      </div>

      <div className="text-xs text-muted-foreground">
        Tip: when Git prompts for a password, paste a token (not your Codeza password).
      </div>
    </div>
  );
}
