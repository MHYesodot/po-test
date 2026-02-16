import Link from "next/link";
import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";

import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getGitHostingMetadataBaseUrl, type GhRepo } from "@/lib/gitHosting";
import { buildGitHostingInternalHeaders, requireGitHostingInternalApiKey } from "@/lib/gitHostingInternal";
import { SubmitButton } from "@/components/SubmitButton";
import { GitCreateRepoAutofocus } from "@/components/GitCreateRepoAutofocus";
import { createGitHostingRepo } from "@/app/git-hosting/actions";

async function listMyRepos(userId: string): Promise<GhRepo[]> {
  const baseUrl = getGitHostingMetadataBaseUrl();
  const url = new URL("/repos", baseUrl);
  url.searchParams.set("ownerType", "USER");
  url.searchParams.set("ownerId", userId);

  const apiKey = requireGitHostingInternalApiKey();

  const res = await fetch(url, {
    headers: {
      accept: "application/json",
      ...buildGitHostingInternalHeaders({ apiKey }),
    },
    cache: "no-store",
  });

  if (res.status === 404) return [];
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`metadata error: ${res.status}: ${text}`);
  }

  const data = (await res.json()) as { repos: GhRepo[] };
  return Array.isArray(data.repos) ? data.repos : [];
}

export default async function GitHostingReposPage() {
  const session = await getServerSession(authOptions);
  const email = session?.user?.email;
  if (!email) redirect("/auth");

  const me = await prisma.user.findUnique({ where: { email }, select: { id: true, username: true } });
  if (!me) redirect("/auth");

  const repos = await listMyRepos(me.id);

  return (
    <main className="max-w-3xl space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold">Git repos</h1>
          <div className="text-sm text-muted-foreground">Owner: @{me.username}</div>
        </div>
      </div>

      <div id="create-repo" className="rounded-lg border border-border/60 bg-card p-4">
        <GitCreateRepoAutofocus />
        <div className="font-semibold">Create repo</div>
        <form action={createGitHostingRepo} className="mt-3 grid gap-3 sm:grid-cols-3">
          <label className="block sm:col-span-2">
            <span className="text-sm">Name</span>
            <input id="create-repo-name" name="name" className="ui-input" placeholder="e.g. my-repo" />
          </label>

          <label className="block">
            <span className="text-sm">Visibility</span>
            <select name="visibility" className="ui-input">
              <option value="PRIVATE">Private</option>
              <option value="INTERNAL">Internal</option>
              <option value="PUBLIC">Public</option>
            </select>
          </label>

          <div className="sm:col-span-3">
            <SubmitButton className="ui-btn ui-btn-primary" pendingText="Creating…">
              Create
            </SubmitButton>
          </div>
        </form>
      </div>

      <div className="rounded-lg border border-border/60 bg-card p-4">
        <div className="flex items-center justify-between">
          <div className="font-semibold">Your repos</div>
          <div className="text-sm text-muted-foreground">{repos.length}</div>
        </div>

        {repos.length === 0 ? (
          <div className="mt-3 text-sm text-muted-foreground">No repos yet.</div>
        ) : (
          <ul className="mt-3 space-y-2">
            {repos.map((r) => (
              <li key={r.id} className="flex items-center justify-between rounded-md border border-border/60 bg-background px-3 py-2">
                <div>
                  <div className="font-medium">{r.name}</div>
                  <div className="text-xs text-muted-foreground">{r.visibility} • {r.shardKey} • {r.primaryRegion}</div>
                </div>
                <div className="flex items-center gap-3">
                  <Link href={`/${encodeURIComponent(me.username ?? "")}/${encodeURIComponent(r.name)}`} className="ui-link text-sm">
                    Browse
                  </Link>
                  <Link href={`/git-hosting/repos/${r.id}`} className="ui-link text-sm">
                    Details
                  </Link>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </main>
  );
}
