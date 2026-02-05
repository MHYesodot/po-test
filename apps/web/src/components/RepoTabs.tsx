"use client";

import Link from "next/link";
import { useSelectedLayoutSegments } from "next/navigation";

function clsx(...parts: Array<string | false | null | undefined>) {
  return parts.filter(Boolean).join(" ");
}

export function RepoTabs({ owner, name }: { owner: string; name: string }) {
  const segments = useSelectedLayoutSegments();

  // For this subtree, segments typically look like:
  // []
  // ["-", "tree", ...]
  // ["-", "blob", ...]
  // ["-", "commits", ...]
  // ["-", "commit", ...]
  // ["-", "branches"]
  // ["-", "tags"]
  const sub = segments[0] === "-" ? segments[1] ?? "" : "";

  const base = `/${encodeURIComponent(owner)}/${encodeURIComponent(name)}`;

  const tabs = [
    { key: "code", label: "Code", href: base },
    { key: "commits", label: "Commits", href: `${base}/-/commits` },
    { key: "branches", label: "Branches", href: `${base}/-/branches` },
    { key: "tags", label: "Tags", href: `${base}/-/tags` },
  ] as const;

  const activeKey = (() => {
    if (!sub) return "code";
    if (sub === "tree" || sub === "blob" || sub === "raw") return "code";
    if (sub === "commits" || sub === "commit") return "commits";
    if (sub === "branches") return "branches";
    if (sub === "tags") return "tags";
    return "code";
  })();

  return (
    <nav aria-label="Repository navigation" className="flex flex-wrap gap-2">
      {tabs.map((t) => {
        const isActive = t.key === activeKey;
        const cls = isActive
          ? "rounded-md border border-border/60 bg-muted px-3 py-2 text-sm font-medium text-foreground"
          : "rounded-md border border-border/60 bg-card px-3 py-2 text-sm text-muted-foreground transition-colors hover:bg-muted";
        return (
          <Link key={t.key} href={t.href} className={clsx(cls)}>
            {t.label}
          </Link>
        );
      })}
    </nav>
  );
}
