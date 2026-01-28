import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";

import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { updatePostComposer } from "@/app/actions";
import { EditPostComposer } from "@/components/EditPostComposer";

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
    select: { id: true, authorId: true, content: true, imageUrls: true },
  });

  if (!post || post.authorId !== me.id) {
    return (
      <main>
        <p>Post not found.</p>
      </main>
    );
  }

  return (
    <main>
      <EditPostComposer
        me={{ username: me.username, name: me.name, avatarUrl: me.avatarUrl }}
        postId={post.id}
        returnTo="/"
        initialContent={post.content}
        initialImageUrls={post.imageUrls}
        action={updatePostComposer}
      />
    </main>
  );
}
