"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";

function normalizeHandle(value: string) {
  return value.trim().replace(/^@+/, "").toLowerCase().slice(0, 50);
}

export function GitRepoTransferForm({
  repoId,
  currentOwnerHandle,
}: {
  repoId: string;
  currentOwnerHandle: string;
}) {
  const router = useRouter();
  const [toHandle, setToHandle] = useState("");
  const [confirm, setConfirm] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const normalized = useMemo(() => normalizeHandle(toHandle), [toHandle]);

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setMessage(null);

    startTransition(async () => {
      try {
        const res = await fetch(`/api/git-hosting/repos/${encodeURIComponent(repoId)}/transfer`, {
          method: "POST",
          headers: { "content-type": "application/json", accept: "application/json" },
          body: JSON.stringify({ toHandle }),
        });

        if (res.status === 404) {
          const data = (await res.json().catch(() => null)) as { message?: string } | null;
          setMessage(data?.message || "Target user not found.");
          return;
        }

        if (res.status === 409) {
          const data = (await res.json().catch(() => null)) as { message?: string } | null;
          setMessage(data?.message || "Transfer failed: name conflict for target owner.");
          return;
        }

        if (!res.ok) {
          const text = await res.text();
          setMessage(`Transfer failed (${res.status}). ${text.slice(0, 200)}`);
          return;
        }

        setMessage(`Transferred to @${normalized}. You may lose access if you are no longer a member.`);
        router.refresh();
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : "";
        setMessage(`Transfer failed. ${msg}`.trim());
      }
    });
  }

  return (
    <form onSubmit={onSubmit} className="mt-3 grid gap-3">
      <div className="text-xs text-muted-foreground">
        Current owner: <span className="font-mono">@{currentOwnerHandle}</span>
      </div>

      <label className="block">
        <span className="text-sm">Transfer to (username)</span>
        <input
          name="toHandle"
          className="ui-input"
          value={toHandle}
          onChange={(e) => setToHandle(e.target.value)}
          placeholder="e.g. alice"
          disabled={isPending}
          autoComplete="off"
        />
      </label>

      <div className="text-xs text-muted-foreground">
        Target: <span className="font-mono">@{normalized || "(empty)"}</span>
      </div>

      <label className="flex items-center gap-2 text-sm text-muted-foreground">
        <input
          type="checkbox"
          checked={confirm}
          onChange={(e) => setConfirm(e.target.checked)}
          disabled={isPending}
        />
        I understand this will change ownership
      </label>

      <div className="flex items-center gap-3">
        <button type="submit" className="ui-btn ui-btn-danger" disabled={isPending || !normalized || !confirm}>
          {isPending ? "Transferring…" : "Transfer"}
        </button>
        {message ? <div className="text-sm text-muted-foreground">{message}</div> : null}
      </div>

      <div className="text-xs text-muted-foreground">
        Note: transfer updates the repo owner in metadata, ensures the new owner has an OWNER grant, and creates a new
        pretty clone URL in storage. Existing pretty URLs are not removed, so old URLs continue to resolve.
      </div>
    </form>
  );
}
