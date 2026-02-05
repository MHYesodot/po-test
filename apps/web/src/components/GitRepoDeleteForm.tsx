"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";

export function GitRepoDeleteForm({
  repoId,
  repoName,
}: {
  repoId: string;
  repoName: string;
}) {
  const router = useRouter();
  const [confirmText, setConfirmText] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const ok = useMemo(() => confirmText.trim() === repoName, [confirmText, repoName]);

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setMessage(null);

    startTransition(async () => {
      try {
        const res = await fetch(`/api/git-hosting/repos/${encodeURIComponent(repoId)}/delete`, {
          method: "POST",
          headers: { accept: "application/json" },
        });

        if (!res.ok) {
          const text = await res.text();
          setMessage(`Delete failed (${res.status}). ${text.slice(0, 200)}`);
          return;
        }

        setMessage("Repo deleted (soft delete). Purge runs asynchronously.");
        router.push("/git-hosting/repos");
        router.refresh();
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : "";
        setMessage(`Delete failed. ${msg}`.trim());
      }
    });
  }

  return (
    <form onSubmit={onSubmit} className="mt-3 grid gap-3">
      <div className="text-xs text-muted-foreground">
        This is a soft delete: the repo disappears from the UI immediately, and storage is purged asynchronously.
      </div>

      <label className="block">
        <span className="text-sm">Type repo name to confirm</span>
        <input
          className="ui-input"
          value={confirmText}
          onChange={(e) => setConfirmText(e.target.value)}
          placeholder={repoName}
          disabled={isPending}
          autoComplete="off"
        />
      </label>

      <div className="flex items-center gap-3">
        <button type="submit" className="ui-btn ui-btn-danger" disabled={isPending || !ok}>
          {isPending ? "Deleting…" : "Delete repo"}
        </button>
        {message ? <div className="text-sm text-muted-foreground">{message}</div> : null}
      </div>
    </form>
  );
}
