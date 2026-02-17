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

async function canViewProject(viewerId: string, projectId: string) {
  const project = await prisma.project.findUnique({
    where: { id: projectId },
    select: {
      id: true,
      ownerId: true,
      visibility: true,
      visibilityExclusions: { select: { userId: true } },
    },
  });
  if (!project) return false;
  if (project.ownerId === viewerId) return true;

  if (project.visibility === "PUBLIC") return true;
  if (project.visibility === "PUBLIC_EXCEPT") {
    return !project.visibilityExclusions.some((x) => x.userId === viewerId);
  }
  if (project.visibility === "FRIENDS") {
    const f = await prisma.friendship.findFirst({
      where: {
        status: "ACCEPTED",
        OR: [
          { requesterId: viewerId, addresseeId: project.ownerId },
          { requesterId: project.ownerId, addresseeId: viewerId },
        ],
      },
      select: { id: true },
    });
    return Boolean(f);
  }

  return false;
}

export async function GET(
  req: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  const api = createApiResponder(req, "GET");
  const { id } = await ctx.params;
  const viewerId = await requireUserId();
  if (!viewerId) return api.json({ error: "Unauthorized" }, 401);

  const ok = await canViewProject(viewerId, id);
  if (!ok) return api.json({ error: "Not allowed" }, 403);

  const url = new URL(req.url);
  const take = Math.min(Math.max(Number(url.searchParams.get("take") ?? 20), 1), 50);
  const cursor = url.searchParams.get("cursor");

  const rows = await prisma.projectLike.findMany({
    where: { projectId: id },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: take + 1,
    ...(cursor
      ? {
          cursor: { id: cursor },
          skip: 1,
        }
      : {}),
    select: {
      id: true,
      reaction: true,
      createdAt: true,
      user: { select: { username: true, name: true, avatarUrl: true } },
      _count: { select: { comments: true } },
      comments: {
        orderBy: { createdAt: "desc" },
        take: 2,
        select: {
          id: true,
          content: true,
          createdAt: true,
          author: { select: { username: true, name: true } },
        },
      },
    },
  });

  const hasMore = rows.length > take;
  const page = hasMore ? rows.slice(0, take) : rows;
  const nextCursor = hasMore ? page[page.length - 1]?.id ?? null : null;

  return api.json({
    items: page.map((r) => ({
      id: r.id,
      reaction: r.reaction,
      createdAt: r.createdAt.toISOString(),
      user: r.user,
      commentCount: r._count.comments,
      comments: r.comments.map((c) => ({
        ...c,
        createdAt: c.createdAt.toISOString(),
      })),
    })),
    nextCursor,
  }, 200);
}
