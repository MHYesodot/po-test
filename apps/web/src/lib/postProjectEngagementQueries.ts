import { prisma } from "@/lib/prisma";

type CursorPageInput = {
  take: number;
  cursor: string | null;
};

export async function canViewPost(viewerId: string, postId: string) {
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

export async function canViewProject(viewerId: string, projectId: string) {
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

export async function getPostIdForComment(commentId: string) {
  const parent = await prisma.postComment.findUnique({
    where: { id: commentId },
    select: { postId: true },
  });
  return parent?.postId ?? null;
}

export async function listPostTopLevelCommentsPage(input: {
  postId: string;
} & CursorPageInput) {
  const rows = await prisma.postComment.findMany({
    where: { postId: input.postId, parentId: null },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: input.take + 1,
    ...(input.cursor
      ? {
          cursor: { id: input.cursor },
          skip: 1,
        }
      : {}),
    include: {
      author: { select: { username: true, name: true } },
      _count: { select: { reactions: true, replies: true } },
    },
  });

  const hasMore = rows.length > input.take;
  const page = hasMore ? rows.slice(0, input.take) : rows;
  const nextCursor = hasMore ? page[page.length - 1]?.id ?? null : null;

  return {
    items: page.map((c) => ({
      id: c.id,
      content: c.content,
      createdAt: c.createdAt.toISOString(),
      author: c.author,
      reactionCount: c._count.reactions,
      replyCount: c._count.replies,
    })),
    nextCursor,
  };
}

export async function listPostRepliesPage(input: {
  parentId: string;
} & CursorPageInput) {
  const rows = await prisma.postComment.findMany({
    where: { parentId: input.parentId },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: input.take + 1,
    ...(input.cursor
      ? {
          cursor: { id: input.cursor },
          skip: 1,
        }
      : {}),
    include: {
      author: { select: { username: true, name: true } },
      _count: { select: { reactions: true, replies: true } },
    },
  });

  const hasMore = rows.length > input.take;
  const page = hasMore ? rows.slice(0, input.take) : rows;
  const nextCursor = hasMore ? page[page.length - 1]?.id ?? null : null;

  return {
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
  };
}

export async function listPostReactionsPage(input: {
  postId: string;
} & CursorPageInput) {
  const rows = await prisma.postLike.findMany({
    where: { postId: input.postId },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: input.take + 1,
    ...(input.cursor
      ? {
          cursor: { id: input.cursor },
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

  const hasMore = rows.length > input.take;
  const page = hasMore ? rows.slice(0, input.take) : rows;
  const nextCursor = hasMore ? page[page.length - 1]?.id ?? null : null;

  return {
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
  };
}

export async function listProjectReactionsPage(input: {
  projectId: string;
} & CursorPageInput) {
  const rows = await prisma.projectLike.findMany({
    where: { projectId: input.projectId },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: input.take + 1,
    ...(input.cursor
      ? {
          cursor: { id: input.cursor },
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

  const hasMore = rows.length > input.take;
  const page = hasMore ? rows.slice(0, input.take) : rows;
  const nextCursor = hasMore ? page[page.length - 1]?.id ?? null : null;

  return {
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
  };
}

export async function createReactionComment(input: {
  authorId: string;
  targetType: "post" | "project";
  likeId: string;
  content: string;
}) {
  if (input.targetType === "post") {
    const like = await prisma.postLike.findUnique({
      where: { id: input.likeId },
      select: { id: true },
    });
    if (!like) return null;

    const created = await prisma.reactionComment.create({
      data: { authorId: input.authorId, postLikeId: like.id, content: input.content },
      select: {
        id: true,
        content: true,
        createdAt: true,
        author: { select: { username: true, name: true } },
      },
    });

    return {
      ...created,
      createdAt: created.createdAt.toISOString(),
    };
  }

  const like = await prisma.projectLike.findUnique({
    where: { id: input.likeId },
    select: { id: true },
  });
  if (!like) return null;

  const created = await prisma.reactionComment.create({
    data: { authorId: input.authorId, projectLikeId: like.id, content: input.content },
    select: {
      id: true,
      content: true,
      createdAt: true,
      author: { select: { username: true, name: true } },
    },
  });

  return {
    ...created,
    createdAt: created.createdAt.toISOString(),
  };
}
