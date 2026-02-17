import { getServerSession } from "next-auth";

import { authOptions } from "@/lib/auth";
import { createApiResponder } from "@/lib/observability/http";
import { prisma } from "@/lib/prisma";

async function requireUserId() {
  const session = await getServerSession(authOptions);
  const email = session?.user?.email;
  if (!email) return null;
  const me = await prisma.user.findUnique({ where: { email }, select: { id: true } });
  return me?.id ?? null;
}

async function canViewPost(viewerId: string, postId: string) {
  const post = await prisma.post.findUnique({
    where: { id: postId },
    select: {
      id: true,
      authorId: true,
      visibility: true,
      visibilityExclusions: { select: { userId: true } },
    },
  });
  if (!post) return false;
  if (post.authorId === viewerId) return true;

  if (post.visibility === "PUBLIC") return true;
  if (post.visibility === "PUBLIC_EXCEPT") {
    return !post.visibilityExclusions.some((x) => x.userId === viewerId);
  }
  if (post.visibility === "FRIENDS") {
    const f = await prisma.friendship.findFirst({
      where: {
        status: "ACCEPTED",
        OR: [
          { requesterId: viewerId, addresseeId: post.authorId },
          { requesterId: post.authorId, addresseeId: viewerId },
        ],
      },
      select: { id: true },
    });
    return Boolean(f);
  }

  return false;
}

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const api = createApiResponder(req, "GET");
  const { id } = await ctx.params;
  const viewerId = await requireUserId();
  if (!viewerId) return api.json({ error: "Unauthorized" }, 401);

  const parent = await prisma.postComment.findUnique({
    where: { id },
    select: { postId: true },
  });
  if (!parent) return api.json({ error: "Not found" }, 404);

  const ok = await canViewPost(viewerId, parent.postId);
  if (!ok) return api.json({ error: "Not allowed" }, 403);

  const url = new URL(req.url);
  const take = Math.min(Math.max(Number(url.searchParams.get("take") ?? 20), 1), 50);
  const cursor = url.searchParams.get("cursor");

  const rows = await prisma.postComment.findMany({
    where: { parentId: id },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: take + 1,
    ...(cursor
      ? {
          cursor: { id: cursor },
          skip: 1,
        }
      : {}),
    include: {
      author: { select: { username: true, name: true } },
      _count: { select: { reactions: true, replies: true } },
    },
  });

  const hasMore = rows.length > take;
  const page = hasMore ? rows.slice(0, take) : rows;
  const nextCursor = hasMore ? page[page.length - 1]?.id ?? null : null;

  return api.json({
    items: page
      .slice()
      .reverse()
      .map((c) => ({
        id: c.id,
        content: c.content,
        createdAt: c.createdAt.toISOString(),
        author: c.author,
        reactionCount: c._count.reactions,
        replyCount: c._count.replies,
      })),
    nextCursor,
  }, 200);
}
