"use client";

export default function RepoError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="rounded-lg border border-border/60 bg-card p-4">
      <div className="text-sm font-semibold">Something went wrong</div>
      <div className="mt-2 text-sm text-muted-foreground">{error.message}</div>
      <button className="ui-btn ui-btn-secondary mt-3" onClick={reset} type="button">
        Retry
      </button>
    </div>
  );
}
