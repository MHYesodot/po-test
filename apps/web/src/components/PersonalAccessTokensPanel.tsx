"use client";

import { useEffect, useMemo, useState } from "react";

type Pat = {
  id: string;
  name: string;
  scopes: Array<"REPO_READ" | "REPO_WRITE" | "REPO_ADMIN">;
  createdAt: string;
  lastUsedAt: string | null;
  expiresAt: string | null;
  revokedAt: string | null;
};

type ListResponse = { pats: Pat[] } | { error: string };

type CreateResponse =
  | { token: string; pat: Pat }
  | { error: string };

export function PersonalAccessTokensPanel() {
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [revoking, setRevoking] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [pats, setPats] = useState<Pat[]>([]);
  const [newName, setNewName] = useState("Codeza Git");
  const [newToken, setNewToken] = useState<string | null>(null);

  const activeCount = useMemo(() => pats.filter((p) => !p.revokedAt).length, [pats]);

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
        body: JSON.stringify({ name: newName, scopes: ["REPO_WRITE"] }),
      });
      const data = (await res.json()) as CreateResponse;
      if (!res.ok || "error" in data) {
        setError("Failed to create token");
        return;
      }

      setNewToken(data.token);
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

          <div className="flex flex-wrap items-center gap-2">
            <button className="ui-btn ui-btn-primary px-4" onClick={create} disabled={creating || !newName.trim()}>
              {creating ? "Creating…" : "Create token"}
            </button>
            <button className="ui-button" onClick={refresh} disabled={loading}>
              Refresh
            </button>
            <div className="text-xs text-muted-foreground">scope: REPO_WRITE</div>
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
                    <div className="font-medium">{p.name}</div>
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
