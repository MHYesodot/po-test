"use client";

import Link from "next/link";
import { useMemo, useState } from "react";

export type BranchSelectorItem = { name: string; oid: string };

export type BranchSelectorTarget =
  | { kind: "tree"; path?: string }
  | { kind: "blob"; path: string };

function clsx(...parts: Array<string | false | null | undefined>) {
  return parts.filter(Boolean).join(" ");
}

export function BranchSelector({
  owner,
  name,
  currentRef,
  branches,
  target,
}: {
  owner: string;
  name: string;
  currentRef: string;
  branches: BranchSelectorItem[];
  target?: BranchSelectorTarget;
}) {
  const [query, setQuery] = useState("");

  const items = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return branches;
    return branches.filter((b) => b.name.toLowerCase().includes(q));
  }, [branches, query]);

  const base = `/${encodeURIComponent(owner)}/${encodeURIComponent(name)}`;
  const effectiveTarget: BranchSelectorTarget = target ?? { kind: "tree" };

  function hrefFor(refName: string) {
    const prefix = `${base}/-/${effectiveTarget.kind}/${encodeURIComponent(refName)}`;
    const p = effectiveTarget.kind === "blob" ? effectiveTarget.path : effectiveTarget.path;
    if (!p) return prefix;
    const encoded = p
      .split("/")
      .filter(Boolean)
      .map(encodeURIComponent)
      .join("/");
    return encoded ? `${prefix}/${encoded}` : prefix;
  }

  return (
    <details className="relative">
      <summary
        className={clsx(
          "list-none cursor-pointer select-none rounded-md border border-border/60 bg-card px-3 py-2 text-sm",
          "text-foreground hover:bg-muted"
        )}
        aria-label="Select branch"
      >
        <span className="font-mono">{currentRef}</span>
        <span className="ml-2 text-muted-foreground">▾</span>
      </summary>

      <div className="absolute left-0 top-full z-20 mt-2 w-[20rem] max-w-[85vw] rounded-lg border border-border/60 bg-card shadow-sm">
        <div className="border-b border-border/60 p-3">
          <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Branches</div>
          <input
            className="ui-input mt-2"
            placeholder="Filter branches…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            autoFocus
          />
        </div>

        <div className="max-h-[18rem] overflow-auto p-2">
          {items.length === 0 ? (
            <div className="px-2 py-3 text-sm text-muted-foreground">No matches.</div>
          ) : (
            <ul className="space-y-1">
              {items.map((b) => {
                const isActive = b.name === currentRef;
                const href = hrefFor(b.name);
                return (
                  <li key={b.name}>
                    <Link
                      href={href}
                      className={clsx(
                        "flex items-center justify-between gap-3 rounded-md px-2 py-2 text-sm transition-colors",
                        isActive ? "bg-muted" : "hover:bg-muted"
                      )}
                    >
                      <span className={clsx("min-w-0 truncate font-mono", isActive && "font-semibold")}>{b.name}</span>
                      <span className="shrink-0 font-mono text-xs text-muted-foreground">{b.oid.slice(0, 10)}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </details>
  );
}
