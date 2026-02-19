import Link from "next/link";
import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";

import { authOptions } from "@/lib/auth";
import { getEditProjectPageData, updateProject } from "@/app/actions";
import { SubmitButton } from "@/components/SubmitButton";
import { getSessionUser } from "@/lib/userDirectory";

export default async function EditProjectPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const session = await getServerSession(authOptions);
  const me = getSessionUser(session);
  if (!me?.id) redirect("/auth");

  const data = await getEditProjectPageData({ meId: me.id, projectId: id });
  if (!data || data.status !== "ok") {
    return (
      <main>
        <p>Project not found.</p>
      </main>
    );
  }

  const action = updateProject.bind(null, data.project.id);
  const excludeText = data.excludeText;
  const topicsText = data.topicsText;

  return (
    <main className="max-w-2xl space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">Edit project</h1>
        <Link href={`/u/${data.meUsername}`} className="ui-link text-sm">
          Back
        </Link>
      </div>

      <form action={action} className="space-y-4">
        <label className="block">
          <span className="text-sm">Title</span>
          <input
            name="title"
            required
            defaultValue={data.project.title}
            className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2"
          />
        </label>

        <label className="block">
          <span className="text-sm">Description (optional)</span>
          <textarea
            name="description"
            rows={4}
            defaultValue={data.project.description ?? ""}
            className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2"
          />
        </label>

        <label className="block">
          <span className="text-sm">Live demo URL (optional)</span>
          <input
            name="liveUrl"
            defaultValue={data.project.liveUrl ?? ""}
            className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2"
          />
        </label>

        <label className="block">
          <span className="text-sm">Repository URL (optional)</span>
          <input
            name="repoUrl"
            defaultValue={data.project.repoUrl ?? ""}
            className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2"
          />
        </label>

        <label className="block">
          <span className="text-sm">Visibility</span>
          <select
            name="visibility"
            className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2"
            defaultValue={data.project.visibility}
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
            className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2"
            placeholder="e.g. Fullstack, Next.js, Cloud"
          />
        </label>

        <label className="block">
          <span className="text-sm">Everyone except (usernames)</span>
          <textarea
            name="excludeUsernames"
            rows={2}
            defaultValue={excludeText}
            className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2"
            placeholder="One username per line (optional)"
          />
        </label>

        <label className="block">
          <span className="text-sm">Upload cover image (optional)</span>
          <input
            name="coverImageFile"
            type="file"
            accept="image/*"
            className="mt-1 w-full rounded-md border border-input bg-card px-3 py-2 text-sm"
          />
        </label>

        <label className="block">
          <span className="text-sm">Cover image URL (optional)</span>
          <input
            name="coverImageUrl"
            defaultValue={data.project.coverImageUrl ?? ""}
            className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2"
          />
        </label>

        <label className="block">
          <span className="text-sm">Upload images (optional)</span>
          <input
            name="imageFiles"
            type="file"
            accept="image/*"
            multiple
            className="mt-1 w-full rounded-md border border-input bg-card px-3 py-2 text-sm"
          />
        </label>

        <label className="block">
          <span className="text-sm">Image URLs (optional)</span>
          <textarea
            name="imageUrls"
            rows={3}
            defaultValue={data.project.imageUrls.join("\n")}
            className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2"
          />
        </label>

        <SubmitButton className="ui-btn ui-btn-primary px-4" pendingText="Saving…">
          Save
        </SubmitButton>
      </form>
    </main>
  );
}
