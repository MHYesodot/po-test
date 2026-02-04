import Link from "next/link";

import type { TreeEntry } from "@/lib/ghBrowse";

function encodePathSegments(path: string) {
  return path
    .split("/")
    .filter(Boolean)
    .map(encodeURIComponent)
    .join("/");
}

function joinPath(basePath: string | undefined, name: string) {
  return basePath ? `${basePath.replace(/\/+$/, "")}/${name}` : name;
}

function IconFolder({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={className}>
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M3 6a2 2 0 0 1 2-2h5l2 2h9a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6Z"
      />
    </svg>
  );
}

function IconFile({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={className}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8l-6-6Z" />
      <path strokeLinecap="round" strokeLinejoin="round" d="M14 2v6h6" />
    </svg>
  );
}

export function RepoFilesTable({
  owner,
  name,
  gitRef,
  entries,
  basePath,
  parentHref,
}: {
  owner: string;
  name: string;
  gitRef: string;
  entries: TreeEntry[];
  basePath?: string;
  parentHref?: string | null;
}) {
  const base = `/${encodeURIComponent(owner)}/${encodeURIComponent(name)}`;

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead className="text-xs text-muted-foreground">
          <tr className="border-b border-border/60">
            <th scope="col" className="px-4 py-2 font-medium">
              Name
            </th>
            <th scope="col" className="hidden px-4 py-2 font-medium md:table-cell">
              Type
            </th>
            <th scope="col" className="hidden px-4 py-2 font-medium md:table-cell">
              Object
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border/60">
          {parentHref ? (
            <tr className="hover:bg-muted/40">
              <td className="px-4 py-2">
                <Link href={parentHref} className="flex min-w-0 items-center gap-2">
                  <IconFolder className="h-4 w-4 shrink-0 text-muted-foreground" />
                  <span className="truncate font-medium">..</span>
                </Link>
              </td>
              <td className="hidden px-4 py-2 text-xs text-muted-foreground md:table-cell">directory</td>
              <td className="hidden px-4 py-2 font-mono text-xs text-muted-foreground md:table-cell">—</td>
            </tr>
          ) : null}

          {entries.map((e) => {
            const isDir = e.type === "tree";
            const fullPath = joinPath(basePath, e.name);
            const href = isDir
              ? `${base}/-/tree/${encodeURIComponent(gitRef)}/${encodePathSegments(fullPath)}`
              : `${base}/-/blob/${encodeURIComponent(gitRef)}/${encodePathSegments(fullPath)}`;

            return (
              <tr key={`${e.type}:${e.oid}:${fullPath}`} className="hover:bg-muted/40">
                <td className="px-4 py-2">
                  <Link href={href} className="flex min-w-0 items-center gap-2">
                    {isDir ? (
                      <IconFolder className="h-4 w-4 shrink-0 text-muted-foreground" />
                    ) : (
                      <IconFile className="h-4 w-4 shrink-0 text-muted-foreground" />
                    )}
                    <span className="truncate font-medium">{e.name}</span>
                  </Link>
                </td>
                <td className="hidden px-4 py-2 text-xs text-muted-foreground md:table-cell">{isDir ? "directory" : "file"}</td>
                <td className="hidden px-4 py-2 font-mono text-xs text-muted-foreground md:table-cell">{e.oid.slice(0, 10)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
