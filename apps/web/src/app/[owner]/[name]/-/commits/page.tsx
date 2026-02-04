import Link from "next/link";
import { notFound } from "next/navigation";

import { BranchSelector } from "@/components/BranchSelector";
import { browseBranches, browseCommits } from "@/lib/ghBrowse";
import { getInternalUserIdFromSession } from "@/lib/internalUser";

export const runtime = "nodejs";

function getErrStatus(err: unknown): number | null {
  if (typeof err === "object" && err && "status" in err) {
    const status = (err as { status?: unknown }).status;
    if (typeof status === "number") return status;
  }
  return null;
}

function clampInt(v: string | undefined, { min, max, fallback }: { min: number; max: number; fallback: number }) {
  const n = v ? Number(v) : NaN;
  if (!Number.isFinite(n)) return fallback;
  const i = Math.trunc(n);
  return Math.max(min, Math.min(max, i));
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

export default async function RepoCommitsPage({
  params,
  searchParams,
}: {
  params: Promise<{ owner: string; name: string }>;
  searchParams: Promise<{ ref?: string; path?: string; cursor?: string; limit?: string }>;
}) {
  const { owner, name } = await params;
  const sp = await searchParams;

  const internalUserId = await getInternalUserIdFromSession();
  const limit = clampInt(sp.limit, { min: 1, max: 100, fallback: 30 });

  let data;
  try {
    data = await browseCommits({ owner, name, ref: sp.ref, path: sp.path, limit, cursor: sp.cursor, internalUserId });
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

  const base = `/${encodeURIComponent(owner)}/${encodeURIComponent(name)}`;

  const nextHref = data.nextCursor
    ? `${base}/-/commits?${new URLSearchParams({
        ...(sp.ref ? { ref: sp.ref } : {}),
        ...(sp.path ? { path: sp.path } : {}),
        limit: String(limit),
        cursor: data.nextCursor,
      }).toString()}`
    : null;

  return (
    <main className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="rounded-full border border-border/60 bg-muted px-2.5 py-1 text-xs font-semibold tracking-wide">
            {data.visibility}
          </div>
          <div className="text-sm text-muted-foreground">
            Ref: <span className="font-mono">{data.ref}</span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {branches.length ? (
            <BranchSelector owner={owner} name={name} currentRef={data.ref} branches={branches} target={{ kind: "tree" }} />
          ) : null}
          <Link className="ui-btn ui-btn-secondary" href={`${base}/-/branches`}>
            Branches
          </Link>
        </div>
      </div>

      <section className="rounded-lg border border-border/60 bg-card">
        <div className="flex items-center justify-between border-b border-border/60 px-4 py-3">
          <div className="text-sm font-semibold">Commits</div>
          <div className="text-xs text-muted-foreground">{data.commits.length}</div>
        </div>

        {data.commits.length === 0 ? (
          <div className="px-4 py-6 text-sm text-muted-foreground">No commits.</div>
        ) : (
          <ul className="divide-y divide-border/60">
            {data.commits.map((c) => {
              const commitHref = `${base}/-/commit/${encodeURIComponent(c.oid)}`;
              return (
                <li key={c.oid} className="px-4 py-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <Link className="block truncate font-medium hover:underline" href={commitHref} title={c.subject}>
                        {c.subject}
                      </Link>
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                        <span className="font-mono">{c.oid.slice(0, 10)}</span>
                        <span>•</span>
                        <span className="truncate">{c.authorName}</span>
                        <span>•</span>
                        <span>{formatDate(c.authoredAt)}</span>
                      </div>
                    </div>

                    <div className="shrink-0">
                      <Link className="ui-btn ui-btn-secondary" href={commitHref}>
                        View
                      </Link>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}

        {nextHref ? (
          <div className="flex items-center justify-end border-t border-border/60 px-4 py-3">
            <Link className="ui-btn ui-btn-secondary" href={nextHref}>
              Next
            </Link>
          </div>
        ) : null}
      </section>
    </main>
  );
}
