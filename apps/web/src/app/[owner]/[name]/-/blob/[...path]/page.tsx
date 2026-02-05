import Link from "next/link";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";

import { BranchSelector } from "@/components/BranchSelector";
import { RepoFilesSidebar } from "@/components/RepoFilesSidebar";
import { RepoFilesPane } from "@/components/RepoFilesPane";
import { browseBlob, browseBranches } from "@/lib/ghBrowse";
import { highlightToTokensByLine, languageFromPath } from "@/lib/codeHighlight";
import { getInternalUserIdFromSession } from "@/lib/internalUser";

export const runtime = "nodejs";

function joinPath(parts: string[]) {
  return parts.filter(Boolean).join("/");
}

function breadcrumbParts(path: string) {
  const out: Array<{ name: string; path: string }> = [];
  const parts = path.split("/").filter(Boolean);
  for (let i = 0; i < parts.length; i++) {
    out.push({ name: parts[i], path: parts.slice(0, i + 1).join("/") });
  }
  return out;
}

function getErrStatus(err: unknown): number | null {
  if (typeof err === "object" && err && "status" in err) {
    const status = (err as { status?: unknown }).status;
    if (typeof status === "number") return status;
  }
  return null;
}

export default async function RepoBlobPage({
  params,
}: {
  params: Promise<{ owner: string; name: string; path: string[] }>;
}) {
  const { owner, name, path } = await params;

  const cookieStore = await cookies();
  const cookieVal = cookieStore.get("repo-files-sidebar-open")?.value;
  const defaultSidebarOpen = cookieVal === "0" ? false : true;

  const [ref, ...rest] = path;
  const filePath = joinPath(rest);
  if (!filePath) notFound();

  const internalUserId = await getInternalUserIdFromSession();

  let blob;
  try {
    blob = await browseBlob({ owner, name, ref, path: filePath, internalUserId });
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

  const rawHref = `/${encodeURIComponent(owner)}/${encodeURIComponent(name)}/-/raw/${encodeURIComponent(blob.ref)}/${blob.path
    .split("/")
    .map(encodeURIComponent)
    .join("/")}`;

  const parentPath = blob.path.split("/").slice(0, -1).join("/");
  const parentHref = `/${encodeURIComponent(owner)}/${encodeURIComponent(name)}/-/tree/${encodeURIComponent(blob.ref)}${
    parentPath ? "/" + parentPath.split("/").map(encodeURIComponent).join("/") : ""
  }`;

  const base = `/${encodeURIComponent(owner)}/${encodeURIComponent(name)}`;

  const crumbs = breadcrumbParts(blob.path);

  const code = !blob.isBinary && blob.content != null ? blob.content.replace(/\r\n/g, "\n") : null;
  const tokensByLine =
    code != null
      ? await highlightToTokensByLine({ code, lang: languageFromPath(blob.path) })
      : null;
  const rawLines = code != null ? code.split("\n") : null;

  return (
    <RepoFilesPane
      storageKey="repo-files-sidebar-open"
      defaultOpen={defaultSidebarOpen}
      sidebar={
        <RepoFilesSidebar
          owner={owner}
          name={name}
          gitRef={blob.ref}
          expandedDirPath={parentPath}
          selectedPath={blob.path}
          internalUserId={internalUserId}
          className="shadow-sm"
        />
      }
    >
      <main className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="rounded-full border border-border/60 bg-muted px-2.5 py-1 text-xs font-semibold tracking-wide">
            {blob.visibility}
          </div>
          <div className="text-sm text-muted-foreground">
            Ref: <span className="font-mono">{blob.ref}</span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {branches.length ? (
            <BranchSelector
              owner={owner}
              name={name}
              currentRef={blob.ref}
              branches={branches}
              target={{ kind: "blob", path: blob.path }}
            />
          ) : null}
          <Link
            className="ui-btn ui-btn-secondary"
            href={`${base}/-/commits?ref=${encodeURIComponent(blob.ref)}&path=${encodeURIComponent(blob.path)}`}
          >
            History
          </Link>
          <Link className="ui-btn ui-btn-secondary" href={parentHref}>
            Back to folder
          </Link>
          <a className="ui-btn ui-btn-secondary" href={rawHref}>
            Download raw
          </a>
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
              const isLast = idx === crumbs.length - 1;
              const href = `${base}/-/tree/${encodeURIComponent(blob.ref)}/${c.path
                .split("/")
                .map(encodeURIComponent)
                .join("/")}`;

              return (
                <span key={c.path}>
                  {isLast ? (
                    <span>{c.name}</span>
                  ) : (
                    <Link href={href} className="hover:underline">
                      {c.name}
                    </Link>
                  )}
                  {idx < crumbs.length - 1 ? " / " : null}
                </span>
              );
            })}
          </span>
        )}
      </div>

      <div className="min-w-0">
        <div className="min-w-0 rounded-lg border border-border/60 bg-card">
          <div className="flex items-center justify-between border-b border-border/60 px-4 py-3">
            <div className="text-sm font-semibold">File</div>
            <div className="text-xs text-muted-foreground">
              {blob.size.toLocaleString()} bytes • {blob.oid.slice(0, 10)}
            </div>
          </div>

          {blob.isBinary ? (
            <div className="px-4 py-6 text-sm text-muted-foreground">Binary file. Use “Download raw”.</div>
          ) : blob.content == null ? (
            <div className="px-4 py-6 text-sm text-muted-foreground">File too large to display. Use “Download raw”.</div>
          ) : (
            <div className="overflow-auto">
              <table className="w-full border-collapse font-mono text-sm leading-6">
                <tbody>
                  {(rawLines ?? [])
                    .map((line, idx) => {
                      const n = idx + 1;
                      const anchor = `L${n}`;
                      const tokens = tokensByLine && tokensByLine[idx] ? tokensByLine[idx] : null;
                      return (
                        <tr key={anchor} className="border-b border-border/40 last:border-0">
                          <td className="sticky left-0 w-14 select-none bg-muted/40 px-3 py-0.5 text-right align-top text-xs text-muted-foreground">
                            <a id={anchor} href={`#${anchor}`} className="block tabular-nums hover:underline">
                              {n}
                            </a>
                          </td>
                          <td className="px-4 py-0.5 align-top">
                            {tokens ? (
                              <span className="whitespace-pre">
                                {tokens.length
                                  ? tokens.map((t, i) => (
                                      <span key={i} style={{ color: t.color || "inherit" }}>
                                        {t.content}
                                      </span>
                                    ))
                                  : "\u00A0"}
                              </span>
                            ) : (
                              <span className="whitespace-pre">{line.length ? line : "\u00A0"}</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      <div className="text-xs text-muted-foreground">
        Tip: switch to folder view at{" "}
        <Link className="hover:underline" href={parentHref}>
          {parentPath || "/"}
        </Link>
      </div>
      </main>
    </RepoFilesPane>
  );
}
