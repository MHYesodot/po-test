"use client";

import Link from "next/link";
import * as React from "react";
import {
  VscChevronDown,
  VscChevronRight,
  VscFile,
  VscFileBinary,
  VscFileCode,
  VscFileMedia,
  VscFilePdf,
  VscFileSubmodule,
  VscJson,
  VscLock,
  VscMarkdown,
  VscPackage,
  VscSymbolFile,
  VscGear,
  VscSettings,
  VscSymbolNamespace,
  VscTerminalBash,
  VscFolder,
  VscFolderOpened,
  VscDatabase,
  VscGlobe,
  VscKey,
  VscFileZip,
  VscServer,
} from "react-icons/vsc";

import type { TreeEntry } from "@/lib/ghBrowse";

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

function extOf(name: string) {
  const idx = name.lastIndexOf(".");
  if (idx <= 0 || idx === name.length - 1) return "";
  return name.slice(idx + 1).toLowerCase();
}

function iconForEntry(entry: TreeEntry) {
  if (entry.type === "tree") return <VscFolder className="h-4 w-4 shrink-0 text-sky-600" />;
  if (entry.type === "commit") return <VscFileSubmodule className="h-4 w-4 shrink-0 text-muted-foreground" />;

  const lower = entry.name.toLowerCase();
  if (lower.startsWith("docker-compose")) {
    return <VscServer className="h-4 w-4 shrink-0 text-sky-700" />;
  }
  switch (lower) {
    case "dockerfile":
      return <VscSymbolNamespace className="h-4 w-4 shrink-0 text-sky-700" />;
    case "package.json":
      return <VscPackage className="h-4 w-4 shrink-0 text-emerald-700" />;
    case "package-lock.json":
    case "yarn.lock":
    case "pnpm-lock.yaml":
      return <VscLock className="h-4 w-4 shrink-0 text-amber-700" />;
    case "tsconfig.json":
    case "next.config.js":
    case "next.config.ts":
    case "eslint.config.js":
    case "eslint.config.mjs":
    case "prettier.config.js":
    case "prettier.config.mjs":
      return <VscGear className="h-4 w-4 shrink-0 text-orange-600" />;
    case ".env":
    case ".env.local":
    case ".env.example":
      return <VscKey className="h-4 w-4 shrink-0 text-amber-700" />;
  }

  const ext = extOf(entry.name);
  switch (ext) {
    case "ts":
    case "tsx":
    case "js":
    case "jsx":
    case "py":
    case "go":
    case "rs":
    case "java":
    case "kt":
    case "c":
    case "cc":
    case "cpp":
    case "h":
    case "hpp":
      return <VscFileCode className="h-4 w-4 shrink-0 text-sky-700" />;
    case "json":
      return <VscJson className="h-4 w-4 shrink-0 text-emerald-600" />;
    case "md":
    case "markdown":
      return <VscMarkdown className="h-4 w-4 shrink-0 text-violet-600" />;
    case "yml":
    case "yaml":
      return <VscSettings className="h-4 w-4 shrink-0 text-orange-600" />;
    case "toml":
    case "ini":
      return <VscGear className="h-4 w-4 shrink-0 text-orange-600" />;
    case "sh":
    case "bash":
      return <VscTerminalBash className="h-4 w-4 shrink-0 text-emerald-700" />;
    case "sql":
    case "prisma":
      return <VscDatabase className="h-4 w-4 shrink-0 text-sky-700" />;
    case "png":
    case "jpg":
    case "jpeg":
    case "gif":
    case "svg":
    case "webp":
      return <VscFileMedia className="h-4 w-4 shrink-0 text-rose-600" />;
    case "zip":
    case "gz":
    case "tgz":
      return <VscFileZip className="h-4 w-4 shrink-0 text-muted-foreground" />;
    case "pdf":
      return <VscFilePdf className="h-4 w-4 shrink-0 text-red-600" />;
    case "lock":
      return <VscSymbolNamespace className="h-4 w-4 shrink-0 text-amber-700" />;
    case "gitignore":
    case "dockerignore":
      return <VscSymbolFile className="h-4 w-4 shrink-0 text-muted-foreground" />;
    case "txt":
      return <VscSymbolFile className="h-4 w-4 shrink-0 text-muted-foreground" />;
    case "xml":
      return <VscGlobe className="h-4 w-4 shrink-0 text-muted-foreground" />;
    case "bin":
      return <VscFileBinary className="h-4 w-4 shrink-0 text-muted-foreground" />;
    default:
      return <VscFile className="h-4 w-4 shrink-0 text-muted-foreground" />;
  }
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
            const icon = isDir ? (
              isExpanded ? (
                <VscFolderOpened className="h-4 w-4 shrink-0 text-sky-600" />
              ) : (
                <VscFolder className="h-4 w-4 shrink-0 text-sky-600" />
              )
            ) : (
              iconForEntry(e)
            );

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
