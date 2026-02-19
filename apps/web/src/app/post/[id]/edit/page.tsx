import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";

import { authOptions } from "@/lib/auth";
import { getEditPostPageData, updatePostComposer } from "@/app/actions";
import { EditPostComposer } from "@/components/EditPostComposer";
import { getSessionUser } from "@/lib/userDirectory";

export default async function EditPostPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const session = await getServerSession(authOptions);
  const me = getSessionUser(session);
  if (!me?.id) redirect("/auth");

  const data = await getEditPostPageData({ meId: me.id, postId: id });
  if (!data || data.status !== "ok") {
    return (
      <main>
        <p>Post not found.</p>
      </main>
    );
  }

  return (
    <main>
      <EditPostComposer
        me={{ username: data.me.username, name: data.me.name, avatarUrl: data.me.avatarUrl }}
        postId={data.post.id}
        returnTo="/"
        initialContent={data.post.content}
        initialImageUrls={data.post.imageUrls}
        action={updatePostComposer}
      />
    </main>
  );
}
