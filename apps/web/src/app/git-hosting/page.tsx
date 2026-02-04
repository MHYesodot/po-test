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
      </div>

      <p className="text-muted-foreground">GitHub/GitLab-style building blocks inside Codeza (control plane first).</p>

      <div className="rounded-lg border border-border/60 bg-card p-4 text-sm text-muted-foreground">
        Use the Git sidebar to navigate (Repositories, Access tokens, Security activity, Admin audit).
      </div>

      <div className="rounded-lg border border-border/60 bg-card p-4">
        <div className="font-semibold">Getting started</div>
        <ol className="mt-3 space-y-2 text-sm text-muted-foreground">
          <li>
            1) Create a repo: open <span className="font-medium text-foreground">Repositories</span> in the Git sidebar, then click <span className="font-medium text-foreground">Create repo</span>.
          </li>
          <li>
            2) Open your repo details and copy the clone URL (use the <span className="font-medium text-foreground">Copy URL</span> button).
          </li>
          <li>
            3) Generate a Personal Access Token (PAT) from the repo page (the PAT box can create + copy a token).
          </li>
          <li>
            4) Clone and push using HTTPS:
            <div className="mt-2 rounded-md border border-border/60 bg-background px-3 py-2 font-mono text-xs text-foreground">
              git clone &lt;CLONE_URL&gt;
              <br />
              cd &lt;REPO&gt;
              <br />
              # when prompted for a password, paste the PAT
              <br />
              git push
            </div>
          </li>
        </ol>
        {!isAdmin ? (
          <div className="mt-3 text-xs text-muted-foreground">
            Admin audit requires <span className="font-mono">CODEZA_ADMIN_EMAILS</span> allowlist.
          </div>
        ) : null}
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <div className="rounded-lg border border-border/60 bg-card p-4">
          <div className="font-semibold">Admin audit</div>
          <div className="mt-2 text-sm text-muted-foreground">Global security & access activity across the Git Hosting system.</div>
          {!isAdmin ? (
            <div className="mt-2 text-xs text-muted-foreground">
              Requires <span className="font-mono">CODEZA_ADMIN_EMAILS</span> allowlist.
            </div>
          ) : null}
        </div>

        <div className="rounded-lg border border-border/60 bg-card p-4">
          <div className="font-semibold">Access tokens</div>
          <div className="mt-2 text-sm text-muted-foreground">Create and revoke Personal Access Tokens for Git HTTPS.</div>
        </div>

        <div className="rounded-lg border border-border/60 bg-card p-4">
          <div className="font-semibold">Repositories</div>
          <div className="mt-2 text-sm text-muted-foreground">Create repos, view routing, and activity.</div>
        </div>

        <div className="rounded-lg border border-border/60 bg-card p-4">
          <div className="font-semibold">Pull requests</div>
          <div className="mt-2 text-sm text-muted-foreground">Review workflow and merge policy (next milestone).</div>
        </div>

        <div className="rounded-lg border border-border/60 bg-card p-4">
          <div className="font-semibold">CI/CD</div>
          <div className="mt-2 text-sm text-muted-foreground">Pipelines triggered from events (planned).</div>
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
