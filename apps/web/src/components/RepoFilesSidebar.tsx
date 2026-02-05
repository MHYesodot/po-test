import { browseTree, type TreeEntry } from "@/lib/ghBrowse";
import { RepoFilesSidebarClient } from "@/components/RepoFilesSidebarClient";

async function buildExpandedTree(opts: {
  owner: string;
  name: string;
  ref: string;
  expandedDirPath: string;
  internalUserId?: string | null;
}) {
  const segments = opts.expandedDirPath.split("/").filter(Boolean);
  const byPath = new Map<string, TreeEntry[]>();

  const root = await browseTree({
    owner: opts.owner,
    name: opts.name,
    ref: opts.ref,
    path: "",
    withLastCommit: false,
    internalUserId: opts.internalUserId,
  });
  byPath.set("", root.entries);

  let acc = "";
  for (const seg of segments) {
    acc = acc ? `${acc}/${seg}` : seg;
    const t = await browseTree({
      owner: opts.owner,
      name: opts.name,
      ref: opts.ref,
      path: acc,
      withLastCommit: false,
      internalUserId: opts.internalUserId,
    });
    byPath.set(acc, t.entries);
  }

  const expandedSet = new Set<string>();
  acc = "";
  for (const seg of segments) {
    acc = acc ? `${acc}/${seg}` : seg;
    expandedSet.add(acc);
  }

  return { byPath, expandedSet };
}

export async function RepoFilesSidebar({
  owner,
  name,
  gitRef,
  expandedDirPath,
  selectedPath,
  internalUserId,
  className,
}: {
  owner: string;
  name: string;
  gitRef: string;
  expandedDirPath: string;
  selectedPath?: string | null;
  internalUserId?: string | null;
  className?: string;
}) {
  const base = `/${encodeURIComponent(owner)}/${encodeURIComponent(name)}`;
  const { byPath, expandedSet } = await buildExpandedTree({
    owner,
    name,
    ref: gitRef,
    expandedDirPath,
    internalUserId,
  });

  const byPathObj: Record<string, TreeEntry[]> = {};
  for (const [k, v] of byPath.entries()) byPathObj[k] = v;

  return (
    <aside className={"rounded-lg border border-border/60 bg-card " + (className ?? "")}>
      <div className="border-b border-border/60 px-3 py-2 text-sm font-semibold">Files</div>
      <RepoFilesSidebarClient
        owner={owner}
        name={name}
        base={base}
        gitRef={gitRef}
        initialByPath={byPathObj}
        initialExpanded={[...expandedSet]}
        selectedPath={selectedPath}
      />
    </aside>
  );
}
