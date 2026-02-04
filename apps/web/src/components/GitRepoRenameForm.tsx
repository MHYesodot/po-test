"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";

function normalizeRepoName(value: string) {
  return value
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "-")
    .replace(/[^a-z0-9._-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/(^-|-$)/g, "")
    .slice(0, 200);
}

export function GitRepoRenameForm({ repoId, currentName }: { repoId: string; currentName: string }) {
  const router = useRouter();
  const [name, setName] = useState(currentName);
  const [message, setMessage] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const normalizedPreview = useMemo(() => normalizeRepoName(name), [name]);

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setMessage(null);

    startTransition(async () => {
      try {
        const res = await fetch(`/api/git-hosting/repos/${encodeURIComponent(repoId)}/rename`, {
          method: "POST",
          headers: { "content-type": "application/json", accept: "application/json" },
          body: JSON.stringify({ name }),
        });

        if (res.status === 409) {
          setMessage("That repo name is already taken for this owner.");
          return;
        }

        if (!res.ok) {
          const text = await res.text();
          setMessage(`Rename failed (${res.status}). ${text.slice(0, 200)}`);
          return;
        }

        const data = (await res.json()) as { normalizedName?: string };
        const finalName = String(data.normalizedName ?? normalizedPreview ?? "");
        setName(finalName || name);
        setMessage("Renamed. Old clone URLs should keep working as aliases.");
        router.refresh();
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : "";
        setMessage(`Rename failed. ${msg}`.trim());
      }
    });
  }

  return (
    <form onSubmit={onSubmit} className="mt-3 grid gap-3">
      <label className="block">
        <span className="text-sm">New name</span>
        <input
          name="name"
          className="ui-input"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="e.g. my-repo"
          disabled={isPending}
          autoComplete="off"
        />
      </label>

      <div className="text-xs text-muted-foreground">
        Normalized: <span className="font-mono">{normalizedPreview || "(empty)"}</span>
      </div>

      <div className="flex items-center gap-3">
        <button type="submit" className="ui-btn ui-btn-primary" disabled={isPending || !normalizedPreview}>
          {isPending ? "Renaming…" : "Rename"}
        </button>
        {message ? <div className="text-sm text-muted-foreground">{message}</div> : null}
      </div>

      <div className="text-xs text-muted-foreground">
        Note: rename updates the canonical repo name in metadata and creates a new pretty clone URL in storage. Existing
        pretty URLs are not removed, so old URLs continue to resolve.
      </div>
    </form>
  );
}
