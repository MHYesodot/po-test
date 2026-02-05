import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";

import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getGitHostingMetadataBaseUrl, type GhRepo } from "@/lib/gitHosting";
import { GitRepoRenameForm } from "@/components/GitRepoRenameForm";
import { GitRepoTransferForm } from "@/components/GitRepoTransferForm";
import { GitRepoArchiveForm } from "@/components/GitRepoArchiveForm";
import { GitRepoDeleteForm } from "@/components/GitRepoDeleteForm";
import { GitRepoDefaultBranchForm } from "@/components/GitRepoDefaultBranchForm";
import { browseBranches } from "@/lib/ghBrowse";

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

export default async function GitHostingRepoSettingsPage({ params }: { params: Promise<{ id: string }> }) {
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

  const ownerHandle = repo.ownerHandle ?? me.username;
  const branches = await (async () => {
    if (!ownerHandle) return [] as Array<{ name: string }>;
    try {
      const data = await browseBranches({ owner: ownerHandle, name: repo.name, limit: 100, internalUserId: me.id });
      return data.branches;
    } catch {
      return [] as Array<{ name: string }>;
    }
  })();

  return (
    <main className="max-w-2xl space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold">Settings</h1>
          <div className="text-sm text-muted-foreground">
            <span className="font-medium">{repo.name}</span> • {repo.visibility}
          </div>
        </div>
      </div>

      <div className="rounded-lg border border-border/60 bg-card p-4">
        <div className="font-semibold">Rename repo</div>
        <GitRepoRenameForm repoId={repo.id} currentName={repo.name} />
      </div>

      <div className="rounded-lg border border-border/60 bg-card p-4">
        <div className="font-semibold">Default branch</div>
        <GitRepoDefaultBranchForm repoId={repo.id} currentDefaultBranch={repo.defaultBranch} branches={branches} />
      </div>

      <div className="rounded-lg border border-border/60 bg-card p-4">
        <div className="font-semibold">Transfer ownership</div>
        <GitRepoTransferForm repoId={repo.id} currentOwnerHandle={me.username} />
      </div>

      <div className="rounded-lg border border-border/60 bg-card p-4">
        <div className="font-semibold">Danger zone</div>
        <div className="mt-2 text-sm text-muted-foreground">
          Archive makes the repo read-only (pushes blocked). Unarchive to re-enable writes.
        </div>
        <GitRepoArchiveForm repoId={repo.id} archivedAt={repo.archivedAt ?? null} />

        <div className="mt-6 text-sm text-muted-foreground">Delete removes the repo from the UI and blocks access.</div>
        <GitRepoDeleteForm repoId={repo.id} repoName={repo.name} />
      </div>
    </main>
  );
}
