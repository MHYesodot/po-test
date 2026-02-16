import Link from "next/link";
import { getServerSession } from "next-auth";
import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getGitHostingMetadataBaseUrl, getGitHostingRouterBaseUrl, type GhRepo, type GhRoute } from "@/lib/gitHosting";
import { buildGitHostingInternalHeaders, getGitHostingInternalApiKey } from "@/lib/gitHostingInternal";
import { GitAccessTokenBox } from "@/components/GitAccessTokenBox";
import { CopyToClipboardButton } from "@/components/CopyToClipboardButton";

function getGhAuthBaseUrl() {
  return process.env.GH_AUTH_BASE_URL ?? "http://localhost:7102";
}

function getGhAuthInternalApiKey() {
  return getGitHostingInternalApiKey();
}

async function getPublicOriginFromRequest(): Promise<string | null> {
  const h = await headers();
  const forwardedHost = h.get("x-forwarded-host") ?? h.get("host");
  if (!forwardedHost) return null;

  const forwardedProto = h.get("x-forwarded-proto") ?? "https";
  return `${forwardedProto}://${forwardedHost}`;
}

function toSameOriginUrl(urlOrPath: string, publicOrigin: string | null): string {
  if (!publicOrigin) return urlOrPath;

  const pub = new URL(publicOrigin);

  // If we get an absolute URL (often internal like http://localhost:7104/...),
  // keep ONLY its path/query and rebase onto the public origin.
  try {
    const upstream = new URL(urlOrPath);
    const rebased = new URL(upstream.pathname + upstream.search, pub);
    return rebased.toString();
  } catch {
    // Otherwise treat it as a path.
    try {
      return new URL(urlOrPath, pub).toString();
    } catch {
      return urlOrPath;
    }
  }
}

async function getRepo(repoId: string): Promise<GhRepo> {
  const baseUrl = getGitHostingMetadataBaseUrl();
  const res = await fetch(new URL(`/repos/${encodeURIComponent(repoId)}`, baseUrl), {
    headers: { accept: "application/json" },
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`metadata error: ${res.status}`);
  const data = (await res.json()) as { repo: GhRepo };
  return data.repo;
}

async function getRoute(repoId: string): Promise<GhRoute> {
  const baseUrl = getGitHostingRouterBaseUrl();
  const res = await fetch(new URL(`/route/${encodeURIComponent(repoId)}`, baseUrl), {
    headers: { accept: "application/json" },
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`router error: ${res.status}`);
  return (await res.json()) as GhRoute;
}

async function getEvents(repoId: string): Promise<Array<{ id: string; topic: string; status: string; createdAt: string; publishedAt: string | null }>> {
  const baseUrl = getGitHostingMetadataBaseUrl();
  const url = new URL('/events', baseUrl);
  url.searchParams.set('repoId', repoId);
  url.searchParams.set('limit', '50');

  const res = await fetch(url, {
    headers: { accept: 'application/json' },
    cache: 'no-store'
  });
  if (!res.ok) return [];
  const data = (await res.json()) as { events: Array<{ id: string; topic: string; status: string; createdAt: string; publishedAt: string | null }> };
  return Array.isArray(data.events) ? data.events : [];
}

export default async function GitHostingRepoDetailsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  const session = await getServerSession(authOptions);
  const email = session?.user?.email;
  if (!email) redirect("/auth");

  const me = await prisma.user.findUnique({ where: { email }, select: { id: true, username: true } });
  if (!me) redirect("/auth");

  const repo = await getRepo(id);
  if (repo.ownerId !== me.id) {
    redirect("/git-hosting/repos");
  }

  const ownerSlug = (repo.ownerHandle ?? me.username ?? "").trim();
  const browseBaseHref = ownerSlug ? `/${encodeURIComponent(ownerSlug)}/${encodeURIComponent(repo.name)}` : null;

  // Best-effort: ensure owner has an explicit grant.
  // This supports repos created before we added the grant-upsert step.
  try {
    const apiKey = getGhAuthInternalApiKey();
    const internalHeaders = apiKey ? buildGitHostingInternalHeaders({ apiKey }) : {};
    const res = await fetch(new URL("/grants", getGhAuthBaseUrl()), {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json",
        ...internalHeaders,
      },
      body: JSON.stringify({
        userId: me.id,
        repoId: repo.id,
        role: "OWNER",
      }),
      cache: "no-store",
    });
    // ignore errors here; the UI still renders, and pushes may still work via fallback.
    void res;
  } catch {
    // ignore
  }

  const route = await getRoute(id);
  const events = await getEvents(id);

  const publicOrigin = (await getPublicOriginFromRequest()) ?? process.env.NEXTAUTH_URL ?? null;
  const gitHttpPublic = toSameOriginUrl(route.endpoints.gitHttp, publicOrigin);

  return (
    <main className="max-w-2xl space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold">{repo.name}</h1>
          <div className="text-sm text-muted-foreground">{repo.visibility}</div>
        </div>
      </div>

      <div className="rounded-lg border border-border/60 bg-card p-4">
        <div className="font-semibold">Routing</div>
        <div className="mt-2 text-sm text-muted-foreground">
          shard: {route.shardKey} • primary: {route.primaryRegion}
        </div>

        <div className="mt-3 grid gap-2 text-sm">
          <div>
            <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Git HTTP</div>
            <div className="break-all font-mono text-xs">{gitHttpPublic}</div>
          </div>
          <div>
            <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Git SSH</div>
            <div className="break-all font-mono text-xs">{route.endpoints.gitSsh}</div>
          </div>
        </div>

        <div className="mt-4 rounded-md border border-border/60 bg-background px-3 py-2">
          <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Clone</div>
          <div className="mt-1 flex items-start justify-between gap-3">
            <div className="break-all font-mono text-xs">git clone {gitHttpPublic}</div>
            <CopyToClipboardButton
              text={gitHttpPublic}
              label="Copy URL"
              copiedLabel="Copied"
              className="ui-button shrink-0"
            />
          </div>
        </div>

        {browseBaseHref ? (
          <div className="mt-4 rounded-md border border-border/60 bg-background px-3 py-2">
            <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Browse</div>
            <div className="mt-2 flex flex-wrap gap-2">
              <Link className="ui-btn ui-btn-secondary" href={browseBaseHref}>
                Code
              </Link>
              <Link className="ui-btn ui-btn-secondary" href={`${browseBaseHref}/-/commits`}>
                Commits
              </Link>
              <Link className="ui-btn ui-btn-secondary" href={`${browseBaseHref}/-/branches`}>
                Branches
              </Link>
            </div>
            <div className="mt-2 text-xs text-muted-foreground">
              Tip: GitLab-style URLs under <span className="font-mono">/{ownerSlug}/{repo.name}/-/…</span>
            </div>
          </div>
        ) : null}

        <GitAccessTokenBox repoId={repo.id} />
      </div>

      <div className="rounded-lg border border-border/60 bg-card p-4">
        <div className="flex items-center justify-between">
          <div className="font-semibold">Activity</div>
          <div className="text-sm text-muted-foreground">{events.length}</div>
        </div>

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
                  created: {new Date(e.createdAt).toLocaleString()} {e.publishedAt ? `• published: ${new Date(e.publishedAt).toLocaleString()}` : ''}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </main>
  );
}
