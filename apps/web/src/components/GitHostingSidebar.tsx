"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

type NavItem = {
  href: string;
  label: string;
};

type NavSection = {
  title: string;
  items: NavItem[];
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

export function GitHostingSidebar({ isAdmin = false }: { isAdmin?: boolean }) {
  const pathname = usePathname();
  const repo = getRepoContext(pathname);

  const sections: NavSection[] = [
    {
      title: "Git Hosting",
      items: [
        { href: "/git-hosting", label: "Dashboard" },
        { href: "/git-hosting/repos", label: "Repositories" },
      ],
    },
    {
      title: "Credentials",
      items: [
        { href: "/settings/access-tokens", label: "Access tokens" },
        { href: "/settings/security", label: "Security activity" },
      ],
    },
  ];

  if (repo) {
    sections.splice(1, 0, {
      title: "Repo",
      items: [
        { href: repo.base, label: "Overview" },
        { href: `${repo.base}/members`, label: "Members" },
      ],
    });
  }

  sections.push({
    title: "Admin",
    items: [{ href: "/admin/audit", label: "Audit log" }],
  });

  sections.push({
    title: "Back",
    items: [{ href: "/", label: "Back to Codeza" }],
  });

  return (
    <aside className="fixed left-0 top-16 hidden h-[calc(100vh-4rem)] w-64 border-r border-border/60 bg-background/70 backdrop-blur sm:block">
      <div className="h-full overflow-auto px-3 py-5">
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
                      }
                      aria-current={active ? "page" : undefined}
                      aria-disabled={disabled ? true : undefined}
                      tabIndex={disabled ? -1 : undefined}
                      onClick={
                        disabled
                          ? (e) => {
                              e.preventDefault();
                            }
                          : undefined
                      }
                    >
                      <span className="truncate">{item.label}</span>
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
  );
}
