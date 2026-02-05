"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";

export function GitRepoDefaultBranchForm({
  repoId,
  currentDefaultBranch,
  branches,
}: {
  repoId: string;
  currentDefaultBranch: string;
  branches: Array<{ name: string }>;
}) {
  const router = useRouter();
  const [defaultBranch, setDefaultBranch] = useState(currentDefaultBranch);
  const [message, setMessage] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const branchNames = useMemo(() => {
    const names = Array.from(new Set(branches.map((b) => b.name).filter(Boolean)));
    names.sort();
    return names;
  }, [branches]);

  const canSubmit = Boolean(defaultBranch.trim());

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setMessage(null);

    startTransition(async () => {
      try {
        const res = await fetch(`/api/git-hosting/repos/${encodeURIComponent(repoId)}/default-branch`, {
          method: "POST",
          headers: { "content-type": "application/json", accept: "application/json" },
          body: JSON.stringify({ defaultBranch }),
        });

        if (!res.ok) {
          const text = await res.text();
          setMessage(`Update failed (${res.status}). ${text.slice(0, 200)}`);
          return;
        }

        setMessage("Default branch updated.");
        router.refresh();
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : "";
        setMessage(`Update failed. ${msg}`.trim());
      }
    });
  }

  return (
    <form onSubmit={onSubmit} className="mt-3 grid gap-3">
      {branchNames.length > 0 ? (
        <label className="block">
          <span className="text-sm">Default branch</span>
          <select
            className="ui-input"
            value={defaultBranch}
            onChange={(e) => setDefaultBranch(e.target.value)}
            disabled={isPending}
          >
            {branchNames.map((b) => (
              <option key={b} value={b}>
                {b}
              </option>
            ))}
          </select>
        </label>
      ) : (
        <label className="block">
          <span className="text-sm">Default branch</span>
          <input
            className="ui-input"
            value={defaultBranch}
            onChange={(e) => setDefaultBranch(e.target.value)}
            placeholder="e.g. main"
            disabled={isPending}
            autoComplete="off"
          />
        </label>
      )}

      <div className="flex items-center gap-3">
        <button type="submit" className="ui-btn ui-btn-primary" disabled={isPending || !canSubmit}>
          {isPending ? "Updating…" : "Update"}
        </button>
        {message ? <div className="text-sm text-muted-foreground">{message}</div> : null}
      </div>

      <div className="text-xs text-muted-foreground">
        Note: this updates metadata and (best-effort) sets the bare repo <span className="font-mono">HEAD</span>.
      </div>
    </form>
  );
}
