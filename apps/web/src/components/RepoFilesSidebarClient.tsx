"use client";

import Link from "next/link";
import * as React from "react";
import {
  VscChevronDown,
  VscChevronRight,
  VscFolder,
  VscFolderOpened,
} from "react-icons/vsc";

import { Icon } from "@iconify/react";

import type { TreeEntry } from "@/lib/ghBrowse";
import { getVscodeIconForTreeEntry } from "@/lib/vscodeFileIcons";

function encodePathSegments(path: string) {
  return path
    .split("/")
    .filter(Boolean)
    .map(encodeURIComponent)
    .join("/");
}

function joinPath(basePath: string, name: string) {
  return basePath ? `${basePath.replace(/\/+$/, "")}/${name}` : name;
}

function sortEntries(entries: TreeEntry[]) {
  return [...entries].sort((a, b) => {
    const aDir = a.type === "tree";
    const bDir = b.type === "tree";
    if (aDir !== bDir) return aDir ? -1 : 1;
    return a.name.localeCompare(b.name);
  });
}

function iconForEntry(entry: TreeEntry, opts?: { expanded?: boolean }) {
  if (entry.type === "tree") {
    return opts?.expanded ? (
      <VscFolderOpened className="h-4 w-4 shrink-0 text-muted-foreground" />
    ) : (
      <VscFolder className="h-4 w-4 shrink-0 text-muted-foreground" />
    );
  }

  const iconData = getVscodeIconForTreeEntry({ type: entry.type, name: entry.name });
  return <Icon icon={iconData} className="h-4 w-4 shrink-0" />;
}

function ToggleChevron({
  canToggle,
  expanded,
  onToggle,
}: {
  canToggle: boolean;
  expanded: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        if (canToggle) onToggle();
      }}
      className={
        "flex h-5 w-5 items-center justify-center rounded hover:bg-muted/50 " +
        (canToggle ? "" : "opacity-40")
      }
      aria-label={expanded ? "Collapse folder" : "Expand folder"}
      title={expanded ? "Collapse" : "Expand"}
      disabled={!canToggle}
    >
      {expanded ? <VscChevronDown className="h-4 w-4" /> : <VscChevronRight className="h-4 w-4" />}
    </button>
  );
}

function SidebarRow({
  href,
  icon,
  label,
  selected,
  depth,
  prefix,
}: {
  href: string;
  icon: React.ReactNode;
  label: string;
  selected: boolean;
  depth: number;
  prefix?: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      className={
        "group flex min-w-0 items-center gap-2 rounded px-2 py-1 text-sm hover:bg-muted/50 " +
        (selected ? "bg-muted/70 font-medium" : "")
      }
      style={{ paddingLeft: `${6 + depth * 12}px` }}
      aria-current={selected ? "page" : undefined}
      title={label}
    >
      {prefix}
      {icon}
      <span className="min-w-0 flex-1 truncate">{label}</span>
    </Link>
  );
}

export function RepoFilesSidebarClient({
  owner,
  name,
  base,
  gitRef,
  initialByPath,
  initialExpanded,
  selectedPath,
}: {
  owner: string;
  name: string;
  base: string;
  gitRef: string;
  initialByPath: Record<string, TreeEntry[]>;
  initialExpanded: string[];
  selectedPath?: string | null;
}) {
  const [byPath, setByPath] = React.useState<Record<string, TreeEntry[]>>(() => initialByPath);
  const byPathRef = React.useRef<Record<string, TreeEntry[]>>(initialByPath);
  const [expanded, setExpanded] = React.useState<Set<string>>(() => new Set(initialExpanded));
  const [loading, setLoading] = React.useState<Set<string>>(() => new Set());

  React.useEffect(() => {
    byPathRef.current = byPath;
  }, [byPath]);

  const ensureLoaded = React.useCallback(
    async (dirPath: string) => {
      if (Object.prototype.hasOwnProperty.call(byPathRef.current, dirPath)) return;

      setLoading((prev) => new Set(prev).add(dirPath));
      try {
        const url = new URL("/api/git-hosting/browse/tree", window.location.origin);
        url.searchParams.set("owner", owner);
        url.searchParams.set("name", name);
        url.searchParams.set("ref", gitRef);
        url.searchParams.set("path", dirPath);

        const res = await fetch(url.toString(), { method: "GET", headers: { accept: "application/json" } });
        if (!res.ok) throw new Error(`tree_fetch_failed:${res.status}`);
        const data = (await res.json()) as { entries?: TreeEntry[] };
        const entries = Array.isArray(data.entries) ? data.entries : [];
        setByPath((prev) => ({ ...prev, [dirPath]: entries }));
      } finally {
        setLoading((prev) => {
          const next = new Set(prev);
          next.delete(dirPath);
          return next;
        });
      }
    },
    [gitRef, name, owner]
  );

  const toggle = React.useCallback(
    async (p: string) => {
      const wasExpanded = expanded.has(p);
      if (wasExpanded) {
        setExpanded((prev) => {
          const next = new Set(prev);
          next.delete(p);
          return next;
        });
        return;
      }

      setExpanded((prev) => {
        const next = new Set(prev);
        next.add(p);
        return next;
      });

      // If expanding a folder we haven't loaded yet, fetch its children.
      if (!Object.prototype.hasOwnProperty.call(byPathRef.current, p)) {
        await ensureLoaded(p);
      }
    },
    [ensureLoaded, expanded]
  );

  const renderTree = React.useCallback(
    (dirPath: string, depth: number): React.ReactNode => {
      const entries = byPath[dirPath] ?? [];
      const sorted = sortEntries(entries);

      return (
        <div className={depth === 0 ? "" : "mt-0.5"}>
          {sorted.map((e) => {
            const isDir = e.type === "tree";
            const fullPath = joinPath(dirPath, e.name);
            const href = isDir
              ? `${base}/-/tree/${encodeURIComponent(gitRef)}/${encodePathSegments(fullPath)}`
              : `${base}/-/blob/${encodeURIComponent(gitRef)}/${encodePathSegments(fullPath)}`;

            const selected = selectedPath ? selectedPath === fullPath : false;
            const isExpanded = isDir && expanded.has(fullPath);
            const icon = iconForEntry(e, { expanded: isExpanded });

            const isLoading = isDir && loading.has(fullPath);

            return (
              <div key={`${e.type}:${e.oid}:${fullPath}`}>
                <SidebarRow
                  href={href}
                  icon={icon}
                  label={e.name}
                  selected={selected}
                  depth={depth}
                  prefix={
                    isDir ? (
                      <ToggleChevron
                        canToggle={!isLoading}
                        expanded={isExpanded}
                        onToggle={() => {
                          void toggle(fullPath);
                        }}
                      />
                    ) : (
                      <span className="inline-block h-5 w-5" />
                    )
                  }
                />
                {isDir && isExpanded ? renderTree(fullPath, depth + 1) : null}
              </div>
            );
          })}
        </div>
      );
    },
    [base, byPath, expanded, gitRef, loading, selectedPath, toggle]
  );

  return <div className="p-2">{renderTree("", 0)}</div>;
}
