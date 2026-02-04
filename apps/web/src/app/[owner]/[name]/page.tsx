import Link from "next/link";
import { notFound } from "next/navigation";

import { browseBlob, browseBranches, browseTree, type TreeEntry } from "@/lib/ghBrowse";
import { BranchSelector } from "@/components/BranchSelector";
import { getInternalUserIdFromSession } from "@/lib/internalUser";
import { RepoReadme } from "@/components/RepoReadme";

export const runtime = "nodejs";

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

export default async function RepoHomePage({ params }: { params: Promise<{ owner: string; name: string }> }) {
  const { owner, name } = await params;

  const internalUserId = await getInternalUserIdFromSession();

  let tree;
  try {
    // Default to HEAD-ish: browse service will validate/normalize.
    tree = await browseTree({ owner, name, path: "", internalUserId });
  } catch (err: unknown) {
    if (getErrStatus(err) === 404) notFound();
    throw err;
  }

  let branches: Array<{ name: string; oid: string }> = [];
  try {
    const b = await browseBranches({ owner, name, limit: 50, internalUserId });
    branches = b.branches;
  } catch {
    // ignore; repo still browsable
  }

  const entries = sortEntries(tree.entries);
  const ref = tree.ref;

  const readmeCandidates = ["README.md", "README.MD", "README.markdown", "README"]; // simple, common set
  let readme:
    | { path: string; markdown: string }
    | { path: string; unavailableReason: "missing" | "binary" | "too_large" }
    | null = null;

  for (const p of readmeCandidates) {
    try {
      const b = await browseBlob({ owner, name, ref, path: p, internalUserId });
      if (b.isBinary) {
        readme = { path: p, unavailableReason: "binary" };
        break;
      }
      if (b.content == null) {
        readme = { path: p, unavailableReason: "too_large" };
        break;
      }
      if (p.toLowerCase().includes("readme") && (p.toLowerCase().endsWith(".md") || p.toLowerCase().endsWith(".markdown"))) {
        readme = { path: p, markdown: b.content };
        break;
      }
    } catch (err: unknown) {
      if (getErrStatus(err) === 404) continue;
      // ignore other errors
    }
  }

  return (
    <main className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="rounded-full border border-border/60 bg-muted px-2.5 py-1 text-xs font-semibold tracking-wide">
            {tree.visibility}
          </div>
          <div className="text-sm text-muted-foreground">
            Default: <span className="font-mono">{tree.defaultBranch}</span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {branches.length ? (
            <BranchSelector owner={owner} name={name} currentRef={ref} branches={branches} target={{ kind: "tree" }} />
          ) : null}
          <Link className="ui-btn ui-btn-secondary" href={`/${encodeURIComponent(owner)}/${encodeURIComponent(name)}/-/commits`}>
            Commits
          </Link>
          <Link className="ui-btn ui-btn-secondary" href={`/${encodeURIComponent(owner)}/${encodeURIComponent(name)}/-/branches`}>
            Branches
          </Link>
          <a
            className="ui-btn ui-btn-secondary"
            href={`/git/${encodeURIComponent(owner)}/${encodeURIComponent(name)}.git`}
            title="Clone via Git Smart HTTP"
          >
            Clone
          </a>
        </div>
      </div>

      <section className="rounded-lg border border-border/60 bg-card">
        <div className="flex items-center justify-between border-b border-border/60 px-4 py-3">
          <div className="text-sm font-semibold">Files</div>
          <div className="text-xs text-muted-foreground">
            ref: <span className="font-mono">{ref}</span>
          </div>
        </div>

        {entries.length === 0 ? (
          <div className="px-4 py-6 text-sm text-muted-foreground">No files found.</div>
        ) : (
          <ul className="divide-y divide-border/60">
            {entries.map((e) => {
              const isDir = e.type === "tree";
              const href = isDir
                ? `/${encodeURIComponent(owner)}/${encodeURIComponent(name)}/-/tree/${encodeURIComponent(ref)}/${encodeURIComponent(e.name)}`
                : `/${encodeURIComponent(owner)}/${encodeURIComponent(name)}/-/blob/${encodeURIComponent(ref)}/${encodeURIComponent(e.name)}`;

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
      </section>

      {readme && "markdown" in readme ? (
        <RepoReadme owner={owner} name={name} gitRef={ref} readmePath={readme.path} markdown={readme.markdown} />
      ) : readme && "unavailableReason" in readme ? (
        <section className="rounded-lg border border-border/60 bg-card">
          <div className="flex items-center justify-between border-b border-border/60 px-4 py-3">
            <div className="text-sm font-semibold">README</div>
            <Link
              className="ui-link text-sm"
              href={`/${encodeURIComponent(owner)}/${encodeURIComponent(name)}/-/blob/${encodeURIComponent(ref)}/${readme.path
                .split("/")
                .map(encodeURIComponent)
                .join("/")}`}
            >
              View file
            </Link>
          </div>
          <div className="px-4 py-6 text-sm text-muted-foreground">
            {readme.unavailableReason === "binary"
              ? "README is binary; view raw/download."
              : readme.unavailableReason === "too_large"
                ? "README is too large to render; view file."
                : "README not found."}
          </div>
        </section>
      ) : null}
    </main>
  );
}
