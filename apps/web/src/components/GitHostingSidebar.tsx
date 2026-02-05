"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useMemo, useState } from "react";

type NavItem = {
  href: string;
  label: string;
  iconOnly?: boolean;
  ariaLabel?: string;
};

type NavSection = {
  title: string;
  items: NavItem[];
};

type RepoInfo = {
  id: string;
  name: string;
  visibility: "PUBLIC" | "INTERNAL" | "PRIVATE";
};

function isActive(pathname: string, href: string): boolean {
  if (href === "/") return pathname === "/";
  return pathname === href || pathname.startsWith(href + "/");
}

function getRepoContext(pathname: string): { repoId: string; base: string } | null {
  // Matches:
  // - /git-hosting/repos/:id
  // - /git-hosting/repos/:id/members
  const match = pathname.match(/^\/git-hosting\/repos\/([^/]+)(?:\/|$)/);
  if (!match) return null;
  const repoId = match[1];
  return { repoId, base: `/git-hosting/repos/${repoId}` };
}

function buildSections(pathname: string, repo: { repoId: string } | null): NavSection[] {

  const sections: NavSection[] = [
    {
      title: "Git Hosting",
      items: [
        { href: "/git-hosting", label: "Dashboard" },
        { href: "/git-hosting/repos", label: "Repositories" },
        { href: "/git-hosting/status", label: "Status" },
      ],
    },
    {
      title: "Credentials",
      items: [
        { href: "/settings/access-tokens", label: "Access tokens" },
        { href: "/settings/security", label: "Security activity" },
      ],
    },
    {
      title: "Admin",
      items: [{ href: "/admin/audit", label: "Audit log" }],
    },
  ];

  if (repo) {
    const base = `/git-hosting/repos/${repo.repoId}`;
    sections.splice(1, 0, {
      title: "Repo",
      items: [
        { href: base, label: "Overview" },
        { href: `${base}/members`, label: "Members" },
        { href: `${base}/settings`, label: "Settings" },
      ],
    });
  }
  return sections;
}

function MobileGitMenu({
  sections,
  isAdmin,
  repoInfo,
}: {
  sections: NavSection[];
  isAdmin: boolean;
  repoInfo: RepoInfo | null;
}) {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();

  return (
    <div className="sm:hidden">
      <div className="sticky top-16 z-30 border-b border-border/60 bg-background/70 px-4 py-2 backdrop-blur">
        <button
          type="button"
          className="inline-flex items-center gap-2 rounded-md border border-border/60 bg-card px-3 py-2 text-sm text-muted-foreground transition-colors hover:bg-muted"
          onClick={() => setOpen(true)}
          aria-label="Open Git navigation"
        >
          <span className="font-semibold text-foreground">Git</span>
          <span className="text-muted-foreground">Menu</span>
        </button>
      </div>

      {open ? (
        <div
          className="fixed inset-0 z-50 bg-black/40"
          role="dialog"
          aria-modal="true"
          aria-label="Git navigation"
          onClick={() => setOpen(false)}
        >
          <div
            className="h-full w-[min(86vw,340px)] border-r border-border/60 bg-background shadow-lg"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-border/60 px-4 py-3">
              <div className="text-sm font-semibold">Git navigation</div>
              <button
                type="button"
                className="rounded-md border border-border/60 bg-card px-3 py-2 text-sm transition-colors hover:bg-muted"
                onClick={() => setOpen(false)}
              >
                Close
              </button>
            </div>

            <div className="h-[calc(100vh-3.5rem)] overflow-auto px-3 py-4">
              {repoInfo ? (
                <div className="mb-4 rounded-md border border-border/60 bg-card px-3 py-2">
                  <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Repo</div>
                  <div className="mt-1 truncate text-sm font-semibold">{repoInfo.name}</div>
                  <div className="mt-0.5 text-xs text-muted-foreground">{repoInfo.visibility}</div>
                </div>
              ) : null}

              <div className="mb-4 px-1">
                <Link
                  href="/git-hosting/repos#create"
                  className="ui-btn ui-btn-primary w-full"
                  onClick={() => setOpen(false)}
                >
                  Create repo
                </Link>
              </div>
              <nav className="space-y-6">
                {sections.map((section) => (
                  <div key={section.title}>
                    <div className="px-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                      {section.title}
                    </div>
                    <div className="mt-2 space-y-1">
                      {section.items.map((item) => {
                        const active = isActive(pathname, item.href);
                        const disabled = section.title === "Admin" && !isAdmin;

                        return (
                          <Link
                            key={item.href}
                            href={item.href}
                            className={
                              "flex items-center justify-between gap-3 rounded-md px-3 py-2 text-sm transition " +
                              (disabled
                                ? "cursor-not-allowed text-muted-foreground/70 hover:bg-transparent"
                                : active
                                  ? "bg-muted text-foreground"
                                  : "text-muted-foreground hover:bg-muted/60 hover:text-foreground")
                              + (item.iconOnly ? " w-10 justify-center" : "")
                            }
                            aria-current={active ? "page" : undefined}
                            aria-disabled={disabled ? true : undefined}
                            tabIndex={disabled ? -1 : undefined}
                            onClick={(e) => {
                              if (disabled) {
                                e.preventDefault();
                                return;
                              }
                              setOpen(false);
                            }}
                          >
                            {item.iconOnly ? (
                              <>
                                <span aria-hidden="true" className="text-base">
                                  {item.label}
                                </span>
                                <span className="sr-only">{item.ariaLabel ?? item.label}</span>
                              </>
                            ) : (
                              <span className="truncate">{item.label}</span>
                            )}
                          </Link>
                        );
                      })}
                    </div>

                    {section.title === "Admin" && !isAdmin ? (
                      <div className="mt-2 px-3 text-xs text-muted-foreground">
                        Requires <span className="font-mono">CODEZA_ADMIN_EMAILS</span> allowlist.
                      </div>
                    ) : null}
                  </div>
                ))}
              </nav>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

export function GitHostingSidebar({
  isAdmin = false,
  repoSlug,
}: {
  isAdmin?: boolean;
  repoSlug?: { owner: string; name: string };
}) {
  const pathname = usePathname();
  const repoCtxFromPath = useMemo(() => getRepoContext(pathname), [pathname]);

  const [resolvedRepoId, setResolvedRepoId] = useState<string | null>(null);
  const repoId = repoCtxFromPath?.repoId ?? resolvedRepoId;

  const sections = useMemo(() => buildSections(pathname, repoId ? { repoId } : null), [pathname, repoId]);
  const [repoInfo, setRepoInfo] = useState<RepoInfo | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        if (repoCtxFromPath?.repoId) {
          setResolvedRepoId(null);

          const res = await fetch(`/api/git-hosting/repos/${encodeURIComponent(repoCtxFromPath.repoId)}`, {
            headers: { accept: "application/json" },
            cache: "no-store",
          });
          if (!res.ok) {
            if (!cancelled) setRepoInfo(null);
            return;
          }

          const data = (await res.json()) as { repo?: RepoInfo };
          const repo = data?.repo;
          if (!cancelled && repo && typeof repo.name === "string") {
            setRepoInfo(repo);
          }
          return;
        }

        if (repoSlug?.owner && repoSlug?.name) {
          const url = new URL("/api/git-hosting/repos/resolve", window.location.origin);
          url.searchParams.set("owner", repoSlug.owner);
          url.searchParams.set("name", repoSlug.name);

          const res = await fetch(url.toString(), {
            headers: { accept: "application/json" },
            cache: "no-store",
          });
          if (!res.ok) {
            if (!cancelled) {
              setResolvedRepoId(null);
              setRepoInfo(null);
            }
            return;
          }

          const data = (await res.json()) as {
            repo?: { id?: string; name?: string; visibility?: RepoInfo["visibility"] };
          };
          const repo = data?.repo;
          if (!cancelled && repo?.id && repo?.name && repo?.visibility) {
            setResolvedRepoId(repo.id);
            setRepoInfo({ id: repo.id, name: repo.name, visibility: repo.visibility });
          }
          return;
        }

        if (!cancelled) {
          setResolvedRepoId(null);
          setRepoInfo(null);
        }
      } catch {
        if (!cancelled) {
          setResolvedRepoId(null);
          setRepoInfo(null);
        }
      }
    }

    void load();
    return () => {
      cancelled = true;
    };
  }, [repoCtxFromPath?.repoId, repoSlug?.owner, repoSlug?.name]);

  return (
    <>
      <MobileGitMenu sections={sections} isAdmin={isAdmin} repoInfo={repoInfo} />

      <aside className="fixed left-0 top-16 hidden h-[calc(100vh-4rem)] w-64 border-r border-border/60 bg-background/70 backdrop-blur sm:block">
        <div className="h-full overflow-auto px-3 py-5">
          {repoInfo ? (
            <div className="mb-4 rounded-md border border-border/60 bg-card px-3 py-2">
              <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Repo</div>
              <div className="mt-1 truncate text-sm font-semibold">{repoInfo.name}</div>
              <div className="mt-0.5 text-xs text-muted-foreground">{repoInfo.visibility}</div>
            </div>
          ) : null}

          <div className="mb-4 px-1">
            <Link href="/git-hosting/repos#create" className="ui-btn ui-btn-primary w-full">
              Create repo
            </Link>
          </div>
          <nav className="space-y-6">
            {sections.map((section) => (
              <div key={section.title}>
                <div className="px-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  {section.title}
                </div>
                <div className="mt-2 space-y-1">
                  {section.items.map((item) => {
                    const active = isActive(pathname, item.href);
                    const disabled = section.title === "Admin" && !isAdmin;
                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        className={
                          "flex items-center justify-between gap-3 rounded-md px-3 py-2 text-sm transition " +
                          (disabled
                            ? "cursor-not-allowed text-muted-foreground/70 hover:bg-transparent"
                            : active
                              ? "bg-muted text-foreground"
                              : "text-muted-foreground hover:bg-muted/60 hover:text-foreground")
                          + (item.iconOnly ? " w-10 justify-center" : "")
                        }
                        aria-current={active ? "page" : undefined}
                        aria-disabled={disabled ? true : undefined}
                        aria-label={item.iconOnly ? item.ariaLabel ?? item.label : undefined}
                        tabIndex={disabled ? -1 : undefined}
                        onClick={
                          disabled
                            ? (e) => {
                                e.preventDefault();
                              }
                            : undefined
                        }
                      >
                        {item.iconOnly ? (
                          <>
                            <span aria-hidden="true" className="text-base">
                              {item.label}
                            </span>
                            <span className="sr-only">{item.ariaLabel ?? item.label}</span>
                          </>
                        ) : (
                          <span className="truncate">{item.label}</span>
                        )}
                      </Link>
                    );
                  })}
                </div>

                {section.title === "Admin" && !isAdmin ? (
                  <div className="mt-2 px-3 text-xs text-muted-foreground">
                    Requires <span className="font-mono">CODEZA_ADMIN_EMAILS</span> allowlist.
                  </div>
                ) : null}
              </div>
            ))}
          </nav>
        </div>
      </aside>
    </>
  );
}
