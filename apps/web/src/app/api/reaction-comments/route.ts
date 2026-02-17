import { getServerSession } from "next-auth";

import { authOptions } from "@/lib/auth";
import { createApiResponder } from "@/lib/observability/http";
import { prisma } from "@/lib/prisma";

async function requireUser() {
  const session = await getServerSession(authOptions);
  const email = session?.user?.email;
  if (!email) return null;
  return prisma.user.findUnique({ where: { email }, select: { id: true, username: true, name: true } });
}

export async function POST(req: Request) {
  const api = createApiResponder(req, "POST");
  const me = await requireUser();
  if (!me) return api.json({ error: "Unauthorized" }, 401);

  const body = (await req.json().catch(() => null)) as null | {
    targetType?: "post" | "project";
    likeId?: string;
    content?: string;
  };

  const targetType = body?.targetType;
  const likeId = String(body?.likeId ?? "").trim();
  const content = String(body?.content ?? "").trim();

  if (targetType !== "post" && targetType !== "project") {
    return api.json({ error: "Invalid targetType" }, 400);
  }
  if (!likeId) return api.json({ error: "Missing likeId" }, 400);
  if (!content) return api.json({ error: "Content is required" }, 400);

  // Minimal authorization: require that the reaction belongs to an existing post/project.
  // Visibility checks for who can view the underlying content are enforced in the reactions list endpoints.
  if (targetType === "post") {
    const like = await prisma.postLike.findUnique({ where: { id: likeId }, select: { id: true, postId: true } });
    if (!like) return api.json({ error: "Reaction not found" }, 404);

    const created = await prisma.reactionComment.create({
      data: { authorId: me.id, postLikeId: like.id, content },
      select: {
        id: true,
        content: true,
        createdAt: true,
        author: { select: { username: true, name: true } },
      },
    });

    return api.json({
      ...created,
      createdAt: created.createdAt.toISOString(),
    }, 200);
  }

  const like = await prisma.projectLike.findUnique({ where: { id: likeId }, select: { id: true, projectId: true } });
  if (!like) return api.json({ error: "Reaction not found" }, 404);

  const created = await prisma.reactionComment.create({
    data: { authorId: me.id, projectLikeId: like.id, content },
    select: {
      id: true,
      content: true,
      createdAt: true,
      author: { select: { username: true, name: true } },
    },
  });

  return api.json({
    ...created,
    createdAt: created.createdAt.toISOString(),
  }, 200);
}
