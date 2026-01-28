import Link from "next/link";
import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";

import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { updateProject } from "@/app/actions";

export default async function EditProjectPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const session = await getServerSession(authOptions);
  const email = session?.user?.email;
  if (!email) redirect("/auth");

  const me = await prisma.user.findUnique({ where: { email } });
  if (!me) redirect("/auth");

  const project = await prisma.project.findUnique({
    where: { id },
    include: {
      visibilityExclusions: { include: { user: { select: { username: true } } } },
      topics: { include: { topic: { select: { name: true } } } },
    },
  });

  if (!project || project.ownerId !== me.id) {
    return (
      <main>
        <p>Project not found.</p>
      </main>
    );
  }

  const action = updateProject.bind(null, project.id);
  const excludeText = project.visibilityExclusions.map((x) => x.user.username).join("\n");
  const topicsText = project.topics.map((t) => t.topic.name).join(", ");

  return (
    <main className="max-w-2xl space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">Edit project</h1>
        <Link href={`/u/${me.username}`} className="text-sm underline">
          Back
        </Link>
      </div>

      <form action={action} className="space-y-4" encType="multipart/form-data">
        <label className="block">
          <span className="text-sm">Title</span>
          <input
            name="title"
            required
            defaultValue={project.title}
            className="mt-1 w-full rounded-md border border-black/[.08] bg-background px-3 py-2 dark:border-white/[.145]"
          />
        </label>

        <label className="block">
          <span className="text-sm">Description (optional)</span>
          <textarea
            name="description"
            rows={4}
            defaultValue={project.description ?? ""}
            className="mt-1 w-full rounded-md border border-black/[.08] bg-background px-3 py-2 dark:border-white/[.145]"
          />
        </label>

        <label className="block">
          <span className="text-sm">Live demo URL (optional)</span>
          <input
            name="liveUrl"
            defaultValue={project.liveUrl ?? ""}
            className="mt-1 w-full rounded-md border border-black/[.08] bg-background px-3 py-2 dark:border-white/[.145]"
          />
        </label>

        <label className="block">
          <span className="text-sm">Repository URL (optional)</span>
          <input
            name="repoUrl"
            defaultValue={project.repoUrl ?? ""}
            className="mt-1 w-full rounded-md border border-black/[.08] bg-background px-3 py-2 dark:border-white/[.145]"
          />
        </label>

        <label className="block">
          <span className="text-sm">Visibility</span>
          <select
            name="visibility"
            className="mt-1 w-full rounded-md border border-black/[.08] bg-background px-3 py-2 dark:border-white/[.145]"
            defaultValue={project.visibility}
          >
            <option value="PRIVATE">Private (only me)</option>
            <option value="FRIENDS">Friends</option>
            <option value="PUBLIC">Everyone</option>
            <option value="PUBLIC_EXCEPT">Everyone except…</option>
          </select>
        </label>

        <label className="block">
          <span className="text-sm">Topics / tags (optional)</span>
          <textarea
            name="topics"
            rows={2}
            defaultValue={topicsText}
            className="mt-1 w-full rounded-md border border-black/[.08] bg-background px-3 py-2 dark:border-white/[.145]"
            placeholder="e.g. Fullstack, Next.js, Cloud"
          />
        </label>

        <label className="block">
          <span className="text-sm">Everyone except (usernames)</span>
          <textarea
            name="excludeUsernames"
            rows={2}
            defaultValue={excludeText}
            className="mt-1 w-full rounded-md border border-black/[.08] bg-background px-3 py-2 dark:border-white/[.145]"
            placeholder="One username per line (optional)"
          />
        </label>

        <label className="block">
          <span className="text-sm">Upload cover image (optional)</span>
          <input
            name="coverImageFile"
            type="file"
            accept="image/*"
            className="mt-1 w-full rounded-md border border-black/[.08] bg-background px-3 py-2 text-sm dark:border-white/[.145]"
          />
        </label>

        <label className="block">
          <span className="text-sm">Cover image URL (optional)</span>
          <input
            name="coverImageUrl"
            defaultValue={project.coverImageUrl ?? ""}
            className="mt-1 w-full rounded-md border border-black/[.08] bg-background px-3 py-2 dark:border-white/[.145]"
          />
        </label>

        <label className="block">
          <span className="text-sm">Upload images (optional)</span>
          <input
            name="imageFiles"
            type="file"
            accept="image/*"
            multiple
            className="mt-1 w-full rounded-md border border-black/[.08] bg-background px-3 py-2 text-sm dark:border-white/[.145]"
          />
        </label>

        <label className="block">
          <span className="text-sm">Image URLs (optional)</span>
          <textarea
            name="imageUrls"
            rows={3}
            defaultValue={project.imageUrls.join("\n")}
            className="mt-1 w-full rounded-md border border-black/[.08] bg-background px-3 py-2 dark:border-white/[.145]"
          />
        </label>

        <button className="rounded-md bg-foreground px-4 py-2 text-sm text-background">
          Save
        </button>
      </form>
    </main>
  );
}
