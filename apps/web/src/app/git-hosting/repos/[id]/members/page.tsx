import Link from "next/link";
import { redirect } from "next/navigation";

import { getServerSession } from "next-auth";

import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { RepoMembersPanel } from "@/components/RepoMembersPanel";
import { getGitHostingMetadataBaseUrl, type GhRepo } from "@/lib/gitHosting";

function getGhAuthBaseUrl() {
  return process.env.GH_AUTH_BASE_URL ?? "http://localhost:7102";
}

function getInternalApiKey() {
  return process.env.GH_AUTH_INTERNAL_API_KEY ?? process.env.GH_AUTH_JWT_SECRET ?? null;
}

async function getRepo(repoId: string): Promise<GhRepo | null> {
  const baseUrl = getGitHostingMetadataBaseUrl();
  const res = await fetch(new URL(`/repos/${encodeURIComponent(repoId)}`, baseUrl), {
    headers: { accept: "application/json" },
    cache: "no-store",
  });
  if (!res.ok) return null;
  const data = (await res.json()) as { repo: GhRepo };
  return data.repo ?? null;
}

async function canManageMembers(meId: string, repo: GhRepo): Promise<boolean> {
  if (repo.ownerId === meId) return true;

  const apiKey = getInternalApiKey();
  if (!apiKey) return false;

  try {
    const upstream = new URL("/grants", getGhAuthBaseUrl());
    upstream.searchParams.set("repoId", repo.id);

    const res = await fetch(upstream.toString(), {
      method: "GET",
      headers: {
        accept: "application/json",
        "x-internal-api-key": apiKey,
      },
      cache: "no-store",
    });
    if (!res.ok) return false;
    const data = (await res.json()) as { grants?: Array<{ userId: string; role: string }> };
    const grants = Array.isArray(data.grants) ? data.grants : [];
    const mine = grants.find((g) => g.userId === meId);
    return Boolean(mine && (mine.role === "OWNER" || mine.role === "ADMIN"));
  } catch {
    return false;
  }
}

export default async function RepoMembersPage({ params }: { params: Promise<{ id: string }> }) {
  const { id: repoId } = await params;

  const session = await getServerSession(authOptions);
  const email = session?.user?.email;
  if (!email) redirect("/auth");

  const me = await prisma.user.findUnique({ where: { email }, select: { id: true } });
  if (!me) redirect("/auth");

  const repo = await getRepo(repoId);
  if (!repo) {
    return (
      <div className="mx-auto max-w-3xl p-6">
        <div className="text-lg font-semibold">Repo not found</div>
        <div className="mt-4">
          <Link className="underline" href="/git-hosting">
            Back to Git Hosting
          </Link>
        </div>
      </div>
    );
  }

  if (!(await canManageMembers(me.id, repo))) {
    return (
      <div className="mx-auto max-w-3xl p-6">
        <div className="text-lg font-semibold">Forbidden</div>
        <div className="mt-2 text-sm text-white/60">Only OWNER or ADMIN can manage members.</div>
        <div className="mt-4">
          <Link className="underline" href={`/git-hosting/repos/${repoId}`}>
            Back to repo
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl p-6">
      <div className="mb-6 flex items-center justify-between gap-4">
        <div>
          <div className="text-sm text-white/60">Repo</div>
          <div className="text-2xl font-semibold">{repo.name}</div>
        </div>
        <div className="flex items-center gap-3">
          <Link className="rounded-lg border border-white/10 px-3 py-2 text-sm" href={`/git-hosting/repos/${repoId}`}>
            Repo
          </Link>
          <Link className="rounded-lg border border-white/10 px-3 py-2 text-sm" href="/git-hosting">
            Git Hosting
          </Link>
        </div>
      </div>

      <RepoMembersPanel repoId={repoId} />
    </div>
  );
}
