"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

type SidebarNavProps = {
  isAdmin?: boolean;
  unreadNotifications?: number;
  unreadMessages?: number;
};

type NavItem = {
  href: string;
  label: string;
  badge?: number;
};

type NavSection = {
  title: string;
  items: NavItem[];
};

function formatBadgeCount(n: number): string {
  if (n <= 0) return "";
  if (n >= 100) return "99+";
  return String(n);
}

function isActive(pathname: string, href: string): boolean {
  if (href === "/") return pathname === "/";
  return pathname === href || pathname.startsWith(href + "/");
}

export function SidebarNav({
  isAdmin,
  unreadNotifications = 0,
  unreadMessages = 0,
}: SidebarNavProps) {
  const pathname = usePathname();

  const sections: NavSection[] = [
    {
      title: "Main",
      items: [
        { href: "/", label: "Home" },
        { href: "/projects", label: "Projects" },
        { href: "/friends", label: "Friends" },
        {
          href: "/notifications",
          label: "Notifications",
          badge: unreadNotifications,
        },
        { href: "/messages", label: "Messages", badge: unreadMessages },
      ],
    },
    {
      title: "Git Hosting",
      items: [
        { href: "/git-hosting", label: "Dashboard" },
        { href: "/git-hosting/repos", label: "Repositories" },
        { href: "/settings/access-tokens", label: "Access tokens" },
        { href: "/settings/security", label: "Security activity" },
      ],
    },
    {
      title: "Settings",
      items: [{ href: "/settings/profile", label: "Profile" }],
    },
  ];

  if (isAdmin) {
    sections.push({
      title: "Admin",
      items: [{ href: "/admin/audit", label: "Audit log" }],
    });
  }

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
                  const badgeText =
                    typeof item.badge === "number"
                      ? formatBadgeCount(item.badge)
                      : "";

                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      className={
                        "flex items-center justify-between gap-3 rounded-md px-3 py-2 text-sm transition " +
                        (active
                          ? "bg-muted text-foreground"
                          : "text-muted-foreground hover:bg-muted/60 hover:text-foreground")
                      }
                      aria-current={active ? "page" : undefined}
                    >
                      <span className="truncate">{item.label}</span>
                      {badgeText ? (
                        <span className="min-w-6 rounded-full bg-primary px-2 py-0.5 text-center text-xs font-semibold text-primary-foreground">
                          {badgeText}
                        </span>
                      ) : null}
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>
      </div>
    </aside>
  );
}
