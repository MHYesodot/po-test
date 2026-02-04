import Link from "next/link";
import { notFound } from "next/navigation";

import { BranchSelector } from "@/components/BranchSelector";
import { browseBranches, browseTree, type TreeEntry } from "@/lib/ghBrowse";
import { getInternalUserIdFromSession } from "@/lib/internalUser";

export const runtime = "nodejs";

function joinPath(parts: string[]) {
  return parts.filter(Boolean).join("/");
}

function getErrStatus(err: unknown): number | null {
  if (typeof err === "object" && err && "status" in err) {
    const status = (err as { status?: unknown }).status;
    if (typeof status === "number") return status;
  }
  return null;
}

function sortEntries(entries: TreeEntry[]) {
  return [...entries].sort((a, b) => {
    const aDir = a.type === "tree";
    const bDir = b.type === "tree";
    if (aDir !== bDir) return aDir ? -1 : 1;
    return a.name.localeCompare(b.name);
  });
}

function breadcrumbParts(path: string) {
  const out: Array<{ name: string; path: string }> = [];
  const parts = path.split("/").filter(Boolean);
  for (let i = 0; i < parts.length; i++) {
    out.push({ name: parts[i], path: parts.slice(0, i + 1).join("/") });
  }
  return out;
}

export default async function RepoTreePage({
  params,
}: {
  params: Promise<{ owner: string; name: string; path: string[] }>;
}) {
  const { owner, name, path } = await params;

  const [ref, ...rest] = path;
  const treePath = joinPath(rest);

  const internalUserId = await getInternalUserIdFromSession();

  let tree;
  try {
    tree = await browseTree({ owner, name, ref, path: treePath, internalUserId });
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

  const entries = sortEntries(tree.entries);
  const crumbs = breadcrumbParts(treePath);

  const base = `/${encodeURIComponent(owner)}/${encodeURIComponent(name)}`;

  return (
    <main className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="rounded-full border border-border/60 bg-muted px-2.5 py-1 text-xs font-semibold tracking-wide">
            {tree.visibility}
          </div>
          <div className="text-sm text-muted-foreground">
            Ref: <span className="font-mono">{tree.ref}</span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {branches.length ? (
            <BranchSelector
              owner={owner}
              name={name}
              currentRef={tree.ref}
              branches={branches}
              target={{ kind: "tree", path: treePath }}
            />
          ) : null}
          <Link
            className="ui-btn ui-btn-secondary"
            href={`${base}/-/commits?ref=${encodeURIComponent(tree.ref)}${treePath ? `&path=${encodeURIComponent(treePath)}` : ""}`}
          >
            Commits
          </Link>
        </div>
      </div>

      <div className="text-sm">
        <span className="text-muted-foreground">Path: </span>
        {crumbs.length === 0 ? (
          <span className="font-mono">/</span>
        ) : (
          <span className="font-mono">
            /{" "}
            {crumbs.map((c, idx) => {
              const href = `${base}/-/tree/${encodeURIComponent(tree.ref)}/${c.path
                .split("/")
                .map(encodeURIComponent)
                .join("/")}`;

              return (
                <span key={c.path}>
                  <Link href={href} className="hover:underline">
                    {c.name}
                  </Link>
                  {idx < crumbs.length - 1 ? " / " : null}
                </span>
              );
            })}
          </span>
        )}
      </div>

      <div className="rounded-lg border border-border/60 bg-card">
        <div className="flex items-center justify-between border-b border-border/60 px-4 py-3">
          <div className="text-sm font-semibold">Files</div>
          <div className="text-xs text-muted-foreground">{entries.length}</div>
        </div>

        {entries.length === 0 ? (
          <div className="px-4 py-6 text-sm text-muted-foreground">Empty directory.</div>
        ) : (
          <ul className="divide-y divide-border/60">
            {entries.map((e) => {
              const isDir = e.type === "tree";
              const nextPath = treePath ? `${treePath}/${e.name}` : e.name;
              const href = isDir
                ? `/${encodeURIComponent(owner)}/${encodeURIComponent(name)}/-/tree/${encodeURIComponent(tree.ref)}/${nextPath
                    .split("/")
                    .map(encodeURIComponent)
                    .join("/")}`
                : `/${encodeURIComponent(owner)}/${encodeURIComponent(name)}/-/blob/${encodeURIComponent(tree.ref)}/${nextPath
                    .split("/")
                    .map(encodeURIComponent)
                    .join("/")}`;

              return (
                <li key={`${e.type}:${e.oid}:${e.name}`} className="px-4 py-3">
                  <Link href={href} className="flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <div className="truncate font-medium">{e.name}</div>
                      <div className="mt-0.5 text-xs text-muted-foreground">{isDir ? "directory" : "file"}</div>
                    </div>
                    <div className="hidden shrink-0 font-mono text-xs text-muted-foreground md:block">{e.oid.slice(0, 10)}</div>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <div className="text-sm text-muted-foreground">
        <Link
          className="hover:underline"
          href={`${base}/-/blob/${encodeURIComponent(tree.ref)}/README.md`}
        >
          Try README.md
        </Link>
      </div>
    </main>
  );
}
