import Link from "next/link";
import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";

import { createProject } from "@/app/actions";
import { authOptions } from "@/lib/auth";

export default async function NewProjectPage() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.email) redirect("/auth");

  return (
    <main className="max-w-2xl space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">New project</h1>
        <Link href="/" className="text-sm underline">
          Back
        </Link>
      </div>

      <form action={createProject} className="space-y-4" encType="multipart/form-data">
        <label className="block">
          <span className="text-sm">Title</span>
          <input
            name="title"
            required
            className="mt-1 w-full rounded-md border border-black/[.08] bg-background px-3 py-2 dark:border-white/[.145]"
            placeholder="My portfolio site"
          />
        </label>

        <label className="block">
          <span className="text-sm">Description (optional)</span>
          <textarea
            name="description"
            rows={4}
            className="mt-1 w-full rounded-md border border-black/[.08] bg-background px-3 py-2 dark:border-white/[.145]"
            placeholder="What is it? What did you build?"
          />
        </label>

        <label className="block">
          <span className="text-sm">Live demo URL (optional)</span>
          <input
            name="liveUrl"
            className="mt-1 w-full rounded-md border border-black/[.08] bg-background px-3 py-2 dark:border-white/[.145]"
            placeholder="https://…"
          />
        </label>

        <label className="block">
          <span className="text-sm">Repository URL (optional)</span>
          <input
            name="repoUrl"
            className="mt-1 w-full rounded-md border border-black/[.08] bg-background px-3 py-2 dark:border-white/[.145]"
            placeholder="https://github.com/…"
          />
        </label>

        <label className="block">
          <span className="text-sm">Visibility</span>
          <select
            name="visibility"
            className="mt-1 w-full rounded-md border border-black/[.08] bg-background px-3 py-2 dark:border-white/[.145]"
            defaultValue="PUBLIC"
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
            className="mt-1 w-full rounded-md border border-black/[.08] bg-background px-3 py-2 dark:border-white/[.145]"
            placeholder="e.g. Backend, PostgreSQL, DevOps (comma or new line separated)"
          />
        </label>

        <label className="block">
          <span className="text-sm">Everyone except (usernames)</span>
          <textarea
            name="excludeUsernames"
            rows={2}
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
            className="mt-1 w-full rounded-md border border-black/[.08] bg-background px-3 py-2 dark:border-white/[.145]"
            placeholder="https://…"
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
            className="mt-1 w-full rounded-md border border-black/[.08] bg-background px-3 py-2 dark:border-white/[.145]"
            placeholder="One per line (or comma-separated)"
          />
        </label>

        <button className="rounded-md bg-foreground px-4 py-2 text-sm text-background">
          Create project
        </button>
      </form>
    </main>
  );
}
