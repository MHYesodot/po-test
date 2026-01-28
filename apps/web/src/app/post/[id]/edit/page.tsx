import Link from "next/link";
import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";

import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { updatePost } from "@/app/actions";

export default async function EditPostPage({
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

  const post = await prisma.post.findUnique({
    where: { id },
    include: {
      visibilityExclusions: { include: { user: { select: { username: true } } } },
      topics: { include: { topic: { select: { name: true } } } },
    },
  });

  if (!post || post.authorId !== me.id) {
    return (
      <main>
        <p>Post not found.</p>
      </main>
    );
  }

  const myProjects = await prisma.project.findMany({
    where: { ownerId: me.id },
    orderBy: { createdAt: "desc" },
    select: { id: true, title: true },
  });

  const action = updatePost.bind(null, post.id);
  const excludeText = post.visibilityExclusions.map((x) => x.user.username).join("\n");
  const topicsText = post.topics.map((t) => t.topic.name).join(", ");

  return (
    <main className="max-w-2xl space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">Edit post</h1>
        <Link href="/" className="text-sm underline">
          Back
        </Link>
      </div>

      <form action={action} className="space-y-4" encType="multipart/form-data">
        <label className="block">
          <span className="text-sm">Content</span>
          <textarea
            name="content"
            required
            rows={6}
            defaultValue={post.content}
            className="mt-1 w-full rounded-md border border-black/[.08] bg-background px-3 py-2 dark:border-white/[.145]"
          />
        </label>

        <label className="block">
          <span className="text-sm">Project (optional)</span>
          <select
            name="projectId"
            className="mt-1 w-full rounded-md border border-black/[.08] bg-background px-3 py-2 dark:border-white/[.145]"
            defaultValue={post.projectId ?? ""}
          >
            <option value="">None</option>
            {myProjects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.title}
              </option>
            ))}
          </select>
        </label>

        <label className="block">
          <span className="text-sm">Visibility</span>
          <select
            name="visibility"
            className="mt-1 w-full rounded-md border border-black/[.08] bg-background px-3 py-2 dark:border-white/[.145]"
            defaultValue={post.visibility}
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
            placeholder="e.g. React, TypeScript, UI"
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
            defaultValue={post.imageUrls.join("\n")}
            className="mt-1 w-full rounded-md border border-black/[.08] bg-background px-3 py-2 dark:border-white/[.145]"
          />
        </label>

        <label className="block">
          <span className="text-sm">Upload video (optional)</span>
          <input
            name="videoFile"
            type="file"
            accept="video/*"
            className="mt-1 w-full rounded-md border border-black/[.08] bg-background px-3 py-2 text-sm dark:border-white/[.145]"
          />
        </label>

        <label className="block">
          <span className="text-sm">Video URL (optional)</span>
          <input
            name="videoUrl"
            defaultValue={post.videoUrl ?? ""}
            className="mt-1 w-full rounded-md border border-black/[.08] bg-background px-3 py-2 dark:border-white/[.145]"
          />
        </label>

        <label className="block">
          <span className="text-sm">Upload audio (optional)</span>
          <input
            name="audioFile"
            type="file"
            accept="audio/*"
            className="mt-1 w-full rounded-md border border-black/[.08] bg-background px-3 py-2 text-sm dark:border-white/[.145]"
          />
        </label>

        <label className="block">
          <span className="text-sm">Audio URL (optional)</span>
          <input
            name="audioUrl"
            defaultValue={post.audioUrl ?? ""}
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
