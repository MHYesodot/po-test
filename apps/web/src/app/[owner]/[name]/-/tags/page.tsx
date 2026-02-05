import Link from "next/link";
import { notFound } from "next/navigation";

import { BranchSelector } from "@/components/BranchSelector";
import { browseBranches, browseTags } from "@/lib/ghBrowse";
import { getInternalUserIdFromSession } from "@/lib/internalUser";

export const runtime = "nodejs";

function getErrStatus(err: unknown): number | null {
  if (typeof err === "object" && err && "status" in err) {
    const status = (err as { status?: unknown }).status;
    if (typeof status === "number") return status;
  }
  return null;
}

export default async function RepoTagsPage({
  params,
}: {
  params: Promise<{ owner: string; name: string }>;
}) {
  const { owner, name } = await params;
  const internalUserId = await getInternalUserIdFromSession();

  let data;
  try {
    data = await browseTags({ owner, name, limit: 100, internalUserId });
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
          {branches.length ? (
            <BranchSelector owner={owner} name={name} currentRef={data.defaultBranch} branches={branches} target={{ kind: "tree" }} />
          ) : null}
          <Link className="ui-btn ui-btn-secondary" href={base}>
            Code
          </Link>
          <Link className="ui-btn ui-btn-secondary" href={`${base}/-/commits`}>
            Commits
          </Link>
        </div>
      </div>

      <section className="rounded-lg border border-border/60 bg-card">
        <div className="flex items-center justify-between border-b border-border/60 px-4 py-3">
          <div className="text-sm font-semibold">Tags</div>
          <div className="text-xs text-muted-foreground">{data.tags.length}</div>
        </div>

        {data.tags.length === 0 ? (
          <div className="px-4 py-6 text-sm text-muted-foreground">No tags found.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-xs text-muted-foreground">
                <tr className="border-b border-border/60">
                  <th scope="col" className="px-4 py-2 font-medium">
                    Tag
                  </th>
                  <th scope="col" className="hidden px-4 py-2 font-medium md:table-cell">
                    Target
                  </th>
                  <th scope="col" className="px-4 py-2 font-medium">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {data.tags.map((t) => {
                  const treeHref = `${base}/-/tree/${encodeURIComponent(t.name)}`;
                  const commitsHref = `${base}/-/commits?ref=${encodeURIComponent(t.name)}`;
                  return (
                    <tr key={t.name} className="hover:bg-muted/40">
                      <td className="px-4 py-2">
                        <Link className="font-mono font-semibold hover:underline" href={treeHref}>
                          {t.name}
                        </Link>
                      </td>
                      <td className="hidden px-4 py-2 font-mono text-xs text-muted-foreground md:table-cell">
                        {t.targetOid.slice(0, 12)}
                      </td>
                      <td className="px-4 py-2">
                        <div className="flex flex-wrap gap-2">
                          <Link className="ui-action" href={treeHref}>
                            Browse
                          </Link>
                          <Link className="ui-action" href={commitsHref}>
                            Commits
                          </Link>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </main>
  );
}
