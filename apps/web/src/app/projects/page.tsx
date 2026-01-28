import Link from "next/link";
import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";

import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export default async function ProjectsPage() {
  const session = await getServerSession(authOptions);
  const email = session?.user?.email;
  if (!email) redirect("/auth");

  const me = await prisma.user.findUnique({
    where: { email },
    select: { id: true, username: true },
  });
  if (!me) redirect("/auth");

  const projects = await prisma.project.findMany({
    where: { ownerId: me.id },
    orderBy: { updatedAt: "desc" },
    select: {
      id: true,
      title: true,
      description: true,
      visibility: true,
      updatedAt: true,
    },
  });

  return (
    <main className="space-y-6">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Projects</h1>
          <p className="mt-1 text-sm text-muted-foreground">Your portfolio projects.</p>
        </div>
        <Link
          href="/projects/new"
          className="rounded-md bg-primary px-3 py-2 text-sm text-primary-foreground transition-colors hover:bg-primary/90"
        >
          New project
        </Link>
      </div>

      {projects.length === 0 ? (
        <div className="rounded-lg border border-border/60 bg-card p-4">
          <p className="text-sm text-muted-foreground">No projects yet.</p>
          <Link href="/projects/new" className="mt-3 inline-block text-sm underline">
            Create your first project
          </Link>
        </div>
      ) : (
        <div className="grid gap-3">
          {projects.map((p) => (
            <div key={p.id} className="rounded-lg border border-border/60 bg-card p-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="font-semibold">{p.title}</h2>
                    <span className="rounded-full border border-border/60 bg-muted px-2 py-0.5 text-xs text-muted-foreground">
                      {p.visibility}
                    </span>
                  </div>
                  {p.description ? (
                    <p className="mt-1 text-sm text-muted-foreground">{p.description}</p>
                  ) : null}
                </div>

                <Link
                  href={`/projects/${p.id}/edit`}
                  className="shrink-0 rounded-md border border-border/60 bg-card px-3 py-2 text-sm text-muted-foreground transition-colors hover:bg-muted"
                >
                  Edit
                </Link>
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="text-sm text-muted-foreground">
        <Link href={`/u/${me.username}`} className="underline">
          View my profile
        </Link>
      </div>
    </main>
  );
}
