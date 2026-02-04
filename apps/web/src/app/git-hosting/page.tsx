import Link from "next/link";
import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";

import { authOptions } from "@/lib/auth";
import { isSiteAdminEmail } from "@/lib/admin";
import { prisma } from "@/lib/prisma";
import { getGitHostingMetadataBaseUrl } from "@/lib/gitHosting";

async function getOwnerEvents(userId: string): Promise<Array<{ id: string; topic: string; aggregateId: string | null; status: string; createdAt: string }>> {
  const baseUrl = getGitHostingMetadataBaseUrl();
  const url = new URL('/events/owner', baseUrl);
  url.searchParams.set('ownerType', 'USER');
  url.searchParams.set('ownerId', userId);
  url.searchParams.set('limit', '20');

  const res = await fetch(url, { headers: { accept: 'application/json' }, cache: 'no-store' });
  if (!res.ok) return [];
  const data = (await res.json()) as {
    events: Array<{ id: string; topic: string; aggregateId: string | null; status: string; createdAt: string }>;
  };
  return Array.isArray(data.events) ? data.events : [];
}

export default async function GitHostingPage() {
  const session = await getServerSession(authOptions);
  const email = session?.user?.email;
  if (!email) redirect("/auth");

  const isAdmin = isSiteAdminEmail(email);

  const me = await prisma.user.findUnique({ where: { email }, select: { id: true, username: true } });
  if (!me) redirect("/auth");

  const events = await getOwnerEvents(me.id);

  return (
    <main className="max-w-4xl space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">Git Hosting</h1>
        <Link href="/" className="ui-link text-sm">
          Back
        </Link>
      </div>

      <p className="text-muted-foreground">GitHub/GitLab-style building blocks inside Codeza (control plane first).</p>

      <div className="grid gap-4 md:grid-cols-2">
        <div className="rounded-lg border border-border/60 bg-card p-4">
          <div className="font-semibold">Admin audit</div>
          <div className="mt-2 text-sm text-muted-foreground">Global security & access activity across the Git Hosting system.</div>
          {!isAdmin ? (
            <div className="mt-2 text-xs text-muted-foreground">
              Requires <span className="font-mono">CODEZA_ADMIN_EMAILS</span> allowlist.
            </div>
          ) : null}
          <div className="mt-4">
            <Link href="/admin/audit" className="ui-btn">
              Open audit log
            </Link>
          </div>
        </div>

        <div className="rounded-lg border border-border/60 bg-card p-4">
          <div className="font-semibold">Access tokens</div>
          <div className="mt-2 text-sm text-muted-foreground">Create and revoke Personal Access Tokens for Git HTTPS.</div>
          <div className="mt-4 flex flex-wrap gap-2">
            <Link href="/settings/access-tokens" className="ui-btn ui-btn-primary">
              Manage tokens
            </Link>
            <Link href="/settings/security" className="ui-btn">
              Security activity
            </Link>
          </div>
        </div>

        <div className="rounded-lg border border-border/60 bg-card p-4">
          <div className="font-semibold">Repositories</div>
          <div className="mt-2 text-sm text-muted-foreground">Create repos, view routing, and activity.</div>
          <div className="mt-4">
            <Link href="/git-hosting/repos" className="ui-btn ui-btn-primary">
              Open repos
            </Link>
          </div>
        </div>

        <div className="rounded-lg border border-border/60 bg-card p-4">
          <div className="font-semibold">Pull requests</div>
          <div className="mt-2 text-sm text-muted-foreground">Review workflow and merge policy (next milestone).</div>
          <div className="mt-4">
            <Link href="/git-hosting/repos" className="ui-btn">
              Go to repos
            </Link>
          </div>
        </div>

        <div className="rounded-lg border border-border/60 bg-card p-4">
          <div className="font-semibold">CI/CD</div>
          <div className="mt-2 text-sm text-muted-foreground">Pipelines triggered from events (planned).</div>
          <div className="mt-4">
            <Link href="/git-hosting/repos" className="ui-btn">
              Go to repos
            </Link>
          </div>
        </div>

        <div className="rounded-lg border border-border/60 bg-card p-4">
          <div className="font-semibold">Your activity</div>
          <div className="mt-1 text-sm text-muted-foreground">@{me.username}</div>
          {events.length === 0 ? (
            <div className="mt-3 text-sm text-muted-foreground">No events yet.</div>
          ) : (
            <ul className="mt-3 space-y-2">
              {events.map((e) => (
                <li key={e.id} className="rounded-md border border-border/60 bg-background px-3 py-2">
                  <div className="flex items-center justify-between gap-3">
                    <div className="font-medium">{e.topic}</div>
                    <div className="text-xs text-muted-foreground">{e.status}</div>
                  </div>
                  <div className="mt-1 text-xs text-muted-foreground">
                    {e.aggregateId ? `repo: ${e.aggregateId} • ` : ''}{new Date(e.createdAt).toLocaleString()}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </main>
  );
}
