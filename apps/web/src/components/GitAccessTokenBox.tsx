"use client";

import { useState } from "react";

type PatSuccessResponse = {
  token: string;
  pat: {
    id: string;
    name: string;
    scopes: Array<"REPO_READ" | "REPO_WRITE" | "REPO_ADMIN">;
    createdAt: string;
    lastUsedAt: string | null;
    expiresAt: string | null;
    revokedAt: string | null;
  };
};

type PatErrorResponse = { error: string; details?: string };

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object";
}

function isPatErrorResponse(value: unknown): value is PatErrorResponse {
  return isRecord(value) && typeof value.error === "string";
}

function isPatSuccessResponse(value: unknown): value is PatSuccessResponse {
  return isRecord(value) && typeof value.token === "string";
}

export function GitAccessTokenBox({ repoId }: { repoId?: string }) {
  const [loading, setLoading] = useState(false);
  const [token, setToken] = useState<string | null>(null);
  const [name, setName] = useState("Codeza Git");
  const [error, setError] = useState<string | null>(null);

  async function ensureOwnerGrant() {
    if (!repoId) return;
    const res = await fetch("/api/git-hosting/grants", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ repoId, role: "OWNER" }),
    });

    if (!res.ok) {
      const text = await res.text();
      throw new Error(text || `grant error (${res.status})`);
    }
  }

  async function generate() {
    setLoading(true);
    setError(null);

    try {
      await ensureOwnerGrant();

      const res = await fetch("/api/git-hosting/pats", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name, scopes: ["REPO_WRITE"] }),
      });
      let data: unknown = null;
      try {
        data = (await res.json()) as unknown;
      } catch {
        data = null;
      }

      if (!res.ok || isPatErrorResponse(data)) {
        setToken(null);
        const details = isRecord(data) && typeof data.details === "string" ? data.details : "";
        const reason = details ? details.slice(0, 300) : "";
        setError(reason ? `Failed to generate token: ${reason}` : "Failed to generate token");
        return;
      }

      if (!isPatSuccessResponse(data)) {
        setToken(null);
        setError("Failed to generate token: invalid response");
        return;
      }

      setToken(data.token);
    } catch (err) {
      setToken(null);
      const msg = err instanceof Error ? err.message : String(err);
      const reason = msg ? msg.slice(0, 300) : "";
      setError(reason ? `Failed to generate token: ${reason}` : "Failed to generate token");
    } finally {
      setLoading(false);
    }
  }

  async function copy() {
    if (!token) return;
    try {
      await navigator.clipboard.writeText(token);
    } catch {
      // ignore
    }
  }

  return (
    <div className="mt-4 rounded-md border border-border/60 bg-background px-3 py-2">
      <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Personal Access Token</div>

      <label className="mt-2 block text-xs text-muted-foreground">
        Token name
        <input className="ui-input mt-1" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Laptop" />
      </label>

      <div className="mt-2 flex flex-wrap items-center gap-2">
        <button className="ui-button" onClick={generate} disabled={loading}>
          {loading ? "Generating…" : token ? "Regenerate" : "Generate"}
        </button>
        {token ? (
          <button className="ui-button" onClick={copy}>
            Copy
          </button>
        ) : null}
      </div>

      {token ? <div className="mt-2 break-all font-mono text-xs">{token}</div> : null}
      {error ? <div className="mt-2 text-xs text-red-600">{error}</div> : null}

      <div className="mt-3 text-xs text-muted-foreground">
        Usage: run <span className="font-mono">git clone &lt;URL&gt;</span> and when prompted for a password, paste this token.
      </div>
    </div>
  );
}
