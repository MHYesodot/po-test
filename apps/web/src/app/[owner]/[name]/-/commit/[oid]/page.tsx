import Link from "next/link";
import { notFound } from "next/navigation";

import { BranchSelector } from "@/components/BranchSelector";
import { browseBranches, browseCommit, browseCommitDiff } from "@/lib/ghBrowse";
import { getInternalUserIdFromSession } from "@/lib/internalUser";

export const runtime = "nodejs";

function getErrStatus(err: unknown): number | null {
  if (typeof err === "object" && err && "status" in err) {
    const status = (err as { status?: unknown }).status;
    if (typeof status === "number") return status;
  }
  return null;
}

function formatDate(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat(undefined, {
    year: "numeric",
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(d);
}

export default async function RepoCommitPage({
  params,
}: {
  params: Promise<{ owner: string; name: string; oid: string }>;
}) {
  const { owner, name, oid } = await params;

  const internalUserId = await getInternalUserIdFromSession();

  let data;
  try {
    data = await browseCommit({ owner, name, oid, internalUserId });
  } catch (err: unknown) {
    if (getErrStatus(err) === 404) notFound();
    throw err;
  }

  let branches: Array<{ name: string; oid: string }> = [];
  try {
    const b = await browseBranches({ owner, name, limit: 50, internalUserId });
    branches = b.branches;
  } catch {
    // ignore
  }

  let diff: { text: string; truncated: boolean } | null = null;
  try {
    const d = await browseCommitDiff({ owner, name, oid, internalUserId });
    diff = { text: d.diff, truncated: d.truncated };
  } catch {
    // ignore; still show commit metadata
  }

  const base = `/${encodeURIComponent(owner)}/${encodeURIComponent(name)}`;
  const commit = data.commit;

  return (
    <main className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <div className="rounded-full border border-border/60 bg-muted px-2.5 py-1 text-xs font-semibold tracking-wide">
              {data.visibility}
            </div>
            <div className="text-xs text-muted-foreground font-mono">{commit.oid}</div>
          </div>

          <h2 className="truncate text-xl font-semibold" title={commit.subject}>
            {commit.subject}
          </h2>

          <div className="text-sm text-muted-foreground">
            {commit.authorName} • {formatDate(commit.authoredAt)}
          </div>
        </div>

        <div className="flex items-center gap-2">
          {branches.length ? (
            <BranchSelector
              owner={owner}
              name={name}
              currentRef={data.defaultBranch}
              branches={branches}
              target={{ kind: "tree" }}
            />
          ) : null}
          <Link className="ui-btn ui-btn-secondary" href={`${base}/-/commits`}>
            Commits
          </Link>
          <Link className="ui-btn ui-btn-secondary" href={`${base}/-/tree/${encodeURIComponent(data.defaultBranch)}`}>
            Browse files
          </Link>
        </div>
      </div>

      <section className="rounded-lg border border-border/60 bg-card">
        <div className="border-b border-border/60 px-4 py-3 text-sm font-semibold">Details</div>
        <div className="px-4 py-4 text-sm">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-muted-foreground">Parents:</span>
            {commit.parents.length === 0 ? (
              <span className="text-muted-foreground">(none)</span>
            ) : (
              commit.parents.map((p) => (
                <Link key={p} href={`${base}/-/commit/${encodeURIComponent(p)}`} className="font-mono text-sm hover:underline">
                  {p.slice(0, 10)}
                </Link>
              ))
            )}
          </div>
        </div>
      </section>

      <section className="rounded-lg border border-border/60 bg-card">
        <div className="flex items-center justify-between border-b border-border/60 px-4 py-3">
          <div className="text-sm font-semibold">Changed files</div>
          <div className="text-xs text-muted-foreground">{commit.files.length}</div>
        </div>

        {commit.files.length === 0 ? (
          <div className="px-4 py-6 text-sm text-muted-foreground">No file changes.</div>
        ) : (
          <ul className="divide-y divide-border/60">
            {commit.files.map((f) => (
              <li key={`${f.status}:${f.path}`} className="px-4 py-3">
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="truncate font-mono text-sm">{f.path}</div>
                    <div className="mt-0.5 text-xs text-muted-foreground">{f.status}</div>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {commit.body ? (
        <section className="rounded-lg border border-border/60 bg-card">
          <div className="border-b border-border/60 px-4 py-3 text-sm font-semibold">Message</div>
          <pre className="whitespace-pre-wrap px-4 py-4 text-sm leading-6">{commit.body}</pre>
        </section>
      ) : null}

      {diff ? (
        <section className="rounded-lg border border-border/60 bg-card">
          <div className="flex items-center justify-between border-b border-border/60 px-4 py-3">
            <div className="text-sm font-semibold">Diff</div>
            <div className="text-xs text-muted-foreground">
              {diff.truncated ? "truncated" : ""}
            </div>
          </div>

          {diff.truncated ? (
            <div className="border-b border-border/60 px-4 py-3 text-xs text-muted-foreground">
              Diff is too large; showing the first part.
            </div>
          ) : null}

          <pre className="overflow-auto px-4 py-4 text-xs leading-5">
            <code>{diff.text || "(no diff)"}</code>
          </pre>
        </section>
      ) : (
        <section className="rounded-lg border border-border/60 bg-card">
          <div className="border-b border-border/60 px-4 py-3 text-sm font-semibold">Diff</div>
          <div className="px-4 py-6 text-sm text-muted-foreground">Diff unavailable.</div>
        </section>
      )}
    </main>
  );
}
