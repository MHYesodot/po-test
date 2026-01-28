import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";

import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

function json(data: unknown, init?: ResponseInit) {
  return NextResponse.json(data, init);
}

async function requireUser() {
  const session = await getServerSession(authOptions);
  const email = session?.user?.email;
  if (!email) return null;
  return prisma.user.findUnique({ where: { email }, select: { id: true, username: true, name: true } });
}

export async function POST(req: Request) {
  const me = await requireUser();
  if (!me) return json({ error: "Unauthorized" }, { status: 401 });

  const body = (await req.json().catch(() => null)) as null | {
    targetType?: "post" | "project";
    likeId?: string;
    content?: string;
  };

  const targetType = body?.targetType;
  const likeId = String(body?.likeId ?? "").trim();
  const content = String(body?.content ?? "").trim();

  if (targetType !== "post" && targetType !== "project") {
    return json({ error: "Invalid targetType" }, { status: 400 });
  }
  if (!likeId) return json({ error: "Missing likeId" }, { status: 400 });
  if (!content) return json({ error: "Content is required" }, { status: 400 });

  // Minimal authorization: require that the reaction belongs to an existing post/project.
  // Visibility checks for who can view the underlying content are enforced in the reactions list endpoints.
  if (targetType === "post") {
    const like = await prisma.postLike.findUnique({ where: { id: likeId }, select: { id: true, postId: true } });
    if (!like) return json({ error: "Reaction not found" }, { status: 404 });

    const created = await prisma.reactionComment.create({
      data: { authorId: me.id, postLikeId: like.id, content },
      select: {
        id: true,
        content: true,
        createdAt: true,
        author: { select: { username: true, name: true } },
      },
    });

    return json({
      ...created,
      createdAt: created.createdAt.toISOString(),
    });
  }

  const like = await prisma.projectLike.findUnique({ where: { id: likeId }, select: { id: true, projectId: true } });
  if (!like) return json({ error: "Reaction not found" }, { status: 404 });

  const created = await prisma.reactionComment.create({
    data: { authorId: me.id, projectLikeId: like.id, content },
    select: {
      id: true,
      content: true,
      createdAt: true,
      author: { select: { username: true, name: true } },
    },
  });

  return json({
    ...created,
    createdAt: created.createdAt.toISOString(),
  });
}
