import Link from "next/link";
import { notFound } from "next/navigation";

import { BranchSelector } from "@/components/BranchSelector";
import { browseBranches } from "@/lib/ghBrowse";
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

export default async function RepoBranchesPage({
  params,
  searchParams,
}: {
  params: Promise<{ owner: string; name: string }>;
  searchParams: Promise<{ cursor?: string; limit?: string }>;
}) {
  const { owner, name } = await params;
  const sp = await searchParams;

  const internalUserId = await getInternalUserIdFromSession();
  const limit = clampInt(sp.limit, { min: 1, max: 100, fallback: 50 });

  let data;
  try {
    data = await browseBranches({ owner, name, limit, cursor: sp.cursor, internalUserId });
  } catch (err: unknown) {
    if (getErrStatus(err) === 404) notFound();
    throw err;
  }

  const base = `/${encodeURIComponent(owner)}/${encodeURIComponent(name)}`;

  const nextHref = data.nextCursor
    ? `${base}/-/branches?cursor=${encodeURIComponent(data.nextCursor)}&limit=${encodeURIComponent(String(limit))}`
    : null;

  return (
    <main className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="rounded-full border border-border/60 bg-muted px-2.5 py-1 text-xs font-semibold tracking-wide">
            {data.visibility}
          </div>
          <div className="text-sm text-muted-foreground">
            Default: <span className="font-mono">{data.defaultBranch}</span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <BranchSelector owner={owner} name={name} currentRef={data.defaultBranch} branches={data.branches} target={{ kind: "tree" }} />
          <Link className="ui-btn ui-btn-secondary" href={`${base}/-/commits`}>
            View commits
          </Link>
        </div>
      </div>

      <section className="rounded-lg border border-border/60 bg-card">
        <div className="flex items-center justify-between border-b border-border/60 px-4 py-3">
          <div className="text-sm font-semibold">Branches</div>
          <div className="text-xs text-muted-foreground">{data.branches.length}</div>
        </div>

        {data.branches.length === 0 ? (
          <div className="px-4 py-6 text-sm text-muted-foreground">No branches.</div>
        ) : (
          <ul className="divide-y divide-border/60">
            {data.branches.map((b) => {
              const isDefault = b.name === data.defaultBranch;
              const treeHref = `${base}/-/tree/${encodeURIComponent(b.name)}`;
              const commitsHref = `${base}/-/commits?ref=${encodeURIComponent(b.name)}`;

              return (
                <li key={b.name} className="px-4 py-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <Link className="truncate font-mono font-semibold hover:underline" href={treeHref}>
                          {b.name}
                        </Link>
                        {isDefault ? (
                          <span className="rounded-full border border-border/60 bg-muted px-2 py-0.5 text-xs text-muted-foreground">default</span>
                        ) : null}
                      </div>
                      <div className="mt-1 text-xs text-muted-foreground font-mono">{b.oid.slice(0, 12)}</div>
                    </div>

                    <div className="flex items-center gap-2">
                      <Link className="ui-btn ui-btn-secondary" href={treeHref}>
                        Browse
                      </Link>
                      <Link className="ui-btn ui-btn-secondary" href={commitsHref}>
                        Commits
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
