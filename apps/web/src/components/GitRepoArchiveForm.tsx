"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";

export function GitRepoArchiveForm({
  repoId,
  archivedAt,
}: {
  repoId: string;
  archivedAt: string | null | undefined;
}) {
  const router = useRouter();
  const isArchived = Boolean(archivedAt);
  const [confirm, setConfirm] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const nextArchived = useMemo(() => !isArchived, [isArchived]);

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setMessage(null);

    startTransition(async () => {
      try {
        const res = await fetch(`/api/git-hosting/repos/${encodeURIComponent(repoId)}/archive`, {
          method: "POST",
          headers: { "content-type": "application/json", accept: "application/json" },
          body: JSON.stringify({ archived: nextArchived }),
        });

        if (!res.ok) {
          const text = await res.text();
          setMessage(`Update failed (${res.status}). ${text.slice(0, 200)}`);
          return;
        }

        setConfirm(false);
        setMessage(nextArchived ? "Repo archived (read-only)." : "Repo unarchived.");
        router.refresh();
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : "";
        setMessage(`Update failed. ${msg}`.trim());
      }
    });
  }

  return (
    <form onSubmit={onSubmit} className="mt-3 grid gap-3">
      <div className="text-sm text-muted-foreground">
        Status: {isArchived ? (
          <span className="font-medium text-amber-600">Archived</span>
        ) : (
          <span className="font-medium text-emerald-600">Active</span>
        )}
      </div>

      <div className="text-xs text-muted-foreground">
        Archiving makes the repo read-only: clones/fetches still work, but pushes are blocked.
      </div>

      <label className="flex items-center gap-2 text-sm text-muted-foreground">
        <input
          type="checkbox"
          checked={confirm}
          onChange={(e) => setConfirm(e.target.checked)}
          disabled={isPending}
        />
        I understand this will {nextArchived ? "block pushes" : "re-enable pushes"}
      </label>

      <div className="flex items-center gap-3">
        <button
          type="submit"
          className={nextArchived ? "ui-btn ui-btn-danger" : "ui-btn ui-btn-primary"}
          disabled={isPending || !confirm}
        >
          {isPending ? "Updating…" : nextArchived ? "Archive" : "Unarchive"}
        </button>
        {message ? <div className="text-sm text-muted-foreground">{message}</div> : null}
      </div>
    </form>
  );
}
