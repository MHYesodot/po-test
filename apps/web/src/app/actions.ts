"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { getServerSession } from "next-auth";
import type { Prisma } from "@prisma/client";
import type { ReactionType as DbReactionType } from "@prisma/client";

import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { saveUploadedFile, saveUploadedFiles } from "@/lib/uploads";
import { graph } from "@/lib/graph";
import { broadcastRealtimeEvent, publishRealtimeToUser } from "@/lib/realtimePublish";
import { sendPushToUser } from "@/lib/push";

async function setToast(message: string) {
  const cookieStore = await cookies();
  cookieStore.set({
    name: "pn_toast",
    value: JSON.stringify({ message, kind: "success" }),
    httpOnly: false,
    sameSite: "lax",
    path: "/",
    maxAge: 30,
  });
}

type Visibility = "PRIVATE" | "FRIENDS" | "PUBLIC" | "PUBLIC_EXCEPT";

type ReactionType = DbReactionType;
const REACTIONS: ReactionType[] = ["LIKE", "LOVE", "CELEBRATE", "SUPPORT", "INSIGHTFUL", "FUNNY"];

function parseReaction(value: unknown): ReactionType | null {
  const s = String(value ?? "").trim().toUpperCase();
  return REACTIONS.includes(s as ReactionType) ? (s as ReactionType) : null;
}

function splitKeywords(value: string | null): string[] {
  if (!value) return [];
  return value
    .split(/\r?\n|,/g)
    .map((s) => s.trim())
    .filter(Boolean);
}

function slugify(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}

async function ensureTopics(names: string[]): Promise<string[]> {
  const cleaned = names
    .map((n) => n.trim())
    .filter(Boolean)
    .slice(0, 20);

  const entries = cleaned
    .map((name) => ({ name, slug: slugify(name) }))
    .filter((t) => t.slug);

  const uniqueBySlug = new Map<string, string>();
  for (const e of entries) {
    if (!uniqueBySlug.has(e.slug)) uniqueBySlug.set(e.slug, e.name);
  }

  const slugs = Array.from(uniqueBySlug.keys());
  if (slugs.length === 0) return [];

  const existing = await prisma.topic.findMany({
    where: { slug: { in: slugs } },
    select: { id: true, slug: true },
  });
  const existingBySlug = new Map(
    existing.map((t: { slug: string; id: string }) => [t.slug, t.id] as const),
  );

  const missing = slugs.filter((s) => !existingBySlug.has(s));
  if (missing.length > 0) {
    await prisma.topic.createMany({
      data: missing.map((slug) => ({ slug, name: uniqueBySlug.get(slug) ?? slug })),
      skipDuplicates: true,
    });
  }

  const all = await prisma.topic.findMany({
    where: { slug: { in: slugs } },
    select: { id: true },
  });
  return all.map((t: { id: string }) => t.id);
}

async function isFriends(viewerId: string, otherId: string) {
  if (!viewerId || !otherId) return false;
  if (viewerId === otherId) return true;
  const f = await prisma.friendship.findFirst({
    where: {
      status: "ACCEPTED",
      OR: [
        { requesterId: viewerId, addresseeId: otherId },
        { requesterId: otherId, addresseeId: viewerId },
      ],
    },
    select: { id: true },
  });
  return Boolean(f);
}

async function assertCanViewPost(viewerId: string, postId: string) {
  const post = await prisma.post.findUnique({
    where: { id: postId },
    select: {
      id: true,
      authorId: true,
      visibility: true,
      visibilityExclusions: { select: { userId: true } },
    },
  });
  if (!post) throw new Error("Post not found");
  if (post.authorId === viewerId) return;

  if (post.visibility === "PUBLIC") return;
  if (post.visibility === "PUBLIC_EXCEPT") {
    if (!post.visibilityExclusions.some((x: { userId: string }) => x.userId === viewerId)) return;
    throw new Error("Not allowed");
  }
  if (post.visibility === "FRIENDS") {
    const ok = await isFriends(viewerId, post.authorId);
    if (ok) return;
    throw new Error("Not allowed");
  }

  throw new Error("Not allowed");
}

async function assertCanViewProject(viewerId: string, projectId: string) {
  const project = await prisma.project.findUnique({
    where: { id: projectId },
    select: {
      id: true,
      ownerId: true,
      visibility: true,
      visibilityExclusions: { select: { userId: true } },
    },
  });
  if (!project) throw new Error("Project not found");
  if (project.ownerId === viewerId) return;

  if (project.visibility === "PUBLIC") return;
  if (project.visibility === "PUBLIC_EXCEPT") {
    if (!project.visibilityExclusions.some((x: { userId: string }) => x.userId === viewerId)) return;
    throw new Error("Not allowed");
  }
  if (project.visibility === "FRIENDS") {
    const ok = await isFriends(viewerId, project.ownerId);
    if (ok) return;
    throw new Error("Not allowed");
  }

  throw new Error("Not allowed");
}

function splitUsernames(value: string | null): string[] {
  if (!value) return [];
  return value
    .split(/\r?\n|,/g)
    .map((s) => s.trim().replace(/^@/, ""))
    .filter(Boolean);
}

function parseVisibility(value: unknown): Visibility {
  const s = String(value ?? "").trim();
  const allowed: Visibility[] = ["PRIVATE", "FRIENDS", "PUBLIC", "PUBLIC_EXCEPT"];
  return allowed.includes(s as Visibility) ? (s as Visibility) : "PUBLIC";
}

function parseLocalDateTime(value: string, tzOffsetMinutes: number): Date | null {
  const m = value.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/);
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const hour = Number(m[4]);
  const minute = Number(m[5]);
  if (
    !Number.isFinite(year) ||
    !Number.isFinite(month) ||
    !Number.isFinite(day) ||
    !Number.isFinite(hour) ||
    !Number.isFinite(minute)
  ) {
    return null;
  }

  const utcMillis = Date.UTC(year, month - 1, day, hour, minute) + tzOffsetMinutes * 60_000;
  const d = new Date(utcMillis);
  return Number.isFinite(d.getTime()) ? d : null;
}

async function usernamesToUserIds(usernames: string[]) {
  if (usernames.length === 0) return [];
  const users = await prisma.user.findMany({
    where: { username: { in: usernames } },
    select: { id: true },
  });
  return users.map((u: { id: string }) => u.id);
}

function splitUrls(value: string | null): string[] {
  if (!value) return [];
  return value
    .split(/\r?\n|,/g)
    .map((s) => s.trim())
    .filter(Boolean);
}

async function requireUser() {
  const session = await getServerSession(authOptions);
  const email = session?.user?.email;
  if (!email) redirect("/auth");

  const user = await prisma.user.findUnique({ where: { email } });
  if (!user) redirect("/auth");
  return user;
}

export async function getNavUserAndUnreadCounts(args: { meId: string }) {
  const me = await prisma.user.findUnique({
    where: { id: args.meId },
    select: { id: true, username: true, name: true, avatarUrl: true },
  });

  if (!me) {
    return {
      me: null as null | { id: string; username: string; name: string | null; avatarUrl: string | null },
      unreadNotifications: 0,
      unreadMessages: 0,
    };
  }

  const [unreadNotifications, unreadMessages] = await Promise.all([
    prisma.notification.count({ where: { userId: me.id, readAt: null, type: { not: "DM" } } }),
    prisma.directMessage.count({ where: { recipientId: me.id, readAt: null } }),
  ]);

  return {
    me,
    unreadNotifications,
    unreadMessages,
  };
}

export async function getFriendsPageData(args: { meId: string; q: string }) {
  const me = await prisma.user.findUnique({ where: { id: args.meId }, select: { id: true, username: true } });
  if (!me) return null;

  const accepted = await prisma.friendship.findMany({
    where: {
      status: "ACCEPTED",
      OR: [{ requesterId: me.id }, { addresseeId: me.id }],
    },
    select: {
      requesterId: true,
      addresseeId: true,
      requester: { select: { username: true, name: true, avatarUrl: true } },
      addressee: { select: { username: true, name: true, avatarUrl: true } },
    },
    orderBy: { updatedAt: "desc" },
  });

  const myFriends: Array<{ username: string; name: string | null; avatarUrl: string | null }> = [];
  for (const f of accepted as Array<{
    requesterId: string;
    addresseeId: string;
    requester: { username: string; name: string | null; avatarUrl: string | null };
    addressee: { username: string; name: string | null; avatarUrl: string | null };
  }>) {
    const u = f.requesterId === me.id ? f.addressee : f.requester;
    if (u.username !== me.username) myFriends.push(u);
  }

  const incoming = await prisma.friendship.findMany({
    where: { status: "PENDING", addresseeId: me.id },
    select: { id: true, requesterId: true, requester: { select: { id: true, username: true, name: true } } },
    orderBy: { updatedAt: "desc" },
  });

  const outgoing = await prisma.friendship.findMany({
    where: { status: "PENDING", requesterId: me.id },
    select: { id: true, addresseeId: true, addressee: { select: { id: true, username: true, name: true } } },
    orderBy: { updatedAt: "desc" },
  });

  const q = args.q.trim();

  const rawResults = q
    ? await prisma.user.findMany({
        where: {
          AND: [
            { id: { not: me.id } },
            {
              OR: [
                { username: { contains: q, mode: "insensitive" } },
                { name: { contains: q, mode: "insensitive" } },
              ],
            },
          ],
        },
        select: { id: true, username: true, name: true },
        take: 20,
      })
    : [];

  const candidateIds = rawResults.map((r) => r.id);
  const candidateFriendships =
    candidateIds.length > 0
      ? await prisma.friendship.findMany({
          where: {
            OR: [
              { requesterId: me.id, addresseeId: { in: candidateIds } },
              { addresseeId: me.id, requesterId: { in: candidateIds } },
            ],
          },
          select: { requesterId: true, addresseeId: true, status: true },
        })
      : [];

  const friendshipByOtherId = new Map<string, "PENDING" | "ACCEPTED" | "REJECTED">();
  for (const f of candidateFriendships) {
    const otherId = f.requesterId === me.id ? f.addresseeId : f.requesterId;
    friendshipByOtherId.set(otherId, f.status);
  }

  const following =
    candidateIds.length > 0
      ? await prisma.userFollow.findMany({
          where: { followerId: me.id, followingId: { in: candidateIds } },
          select: { followingId: true },
        })
      : [];
  const followingSet = new Set<string>();
  for (const f of following as Array<{ followingId: string }>) followingSet.add(f.followingId);

  const results = rawResults.map((u) => ({
    ...u,
    friendshipStatus: friendshipByOtherId.get(u.id) ?? null,
    isFollowing: followingSet.has(u.id),
  }));

  return {
    meUsername: me.username,
    myFriends,
    incoming,
    outgoing,
    results,
  };
}

export async function getNotificationsPageData(args: { meId: string }) {
  const me = await prisma.user.findUnique({ where: { id: args.meId }, select: { id: true, username: true } });
  if (!me) return null;

  const items = await prisma.notification.findMany({
    where: { userId: me.id, type: { not: "DM" } },
    orderBy: { createdAt: "desc" },
    take: 100,
    include: { actor: { select: { username: true, name: true, avatarUrl: true } } },
  });

  return {
    meUsername: me.username,
    items: items.map((n) => ({
      id: n.id,
      type: n.type,
      title: n.title,
      body: n.body,
      href: n.href,
      createdAt: n.createdAt.toISOString(),
      readAt: n.readAt ? n.readAt.toISOString() : null,
      actor: n.actor,
    })),
  };
}

export async function getProfileSettingsPageData(args: { meId: string }) {
  const me = await prisma.user.findUnique({
    where: { id: args.meId },
    include: {
      interests: { include: { topic: { select: { name: true } } } },
      topicFollows: { include: { topic: { select: { name: true } } } },
    },
  });
  if (!me) return null;

  const interestNames: string[] = [];
  for (const i of me.interests as Array<{ topic: { name: string } }>) {
    interestNames.push(i.topic.name);
  }
  const followNames: string[] = [];
  for (const f of me.topicFollows as Array<{ topic: { name: string } }>) {
    followNames.push(f.topic.name);
  }

  return {
    me,
    interestsText: interestNames.join(", "),
    followsText: followNames.join(", "),
  };
}

export async function getEditPostPageData(args: { meId: string; postId: string }) {
  const me = await prisma.user.findUnique({
    where: { id: args.meId },
    select: { id: true, username: true, name: true, avatarUrl: true },
  });
  if (!me) return null;

  const post = await prisma.post.findUnique({
    where: { id: args.postId },
    select: { id: true, authorId: true, content: true, imageUrls: true },
  });
  if (!post || post.authorId !== me.id) {
    return { status: "not-found" as const };
  }

  return {
    status: "ok" as const,
    me,
    post,
  };
}

export async function getProjectsPageData(args: { meId: string }) {
  const me = await prisma.user.findUnique({
    where: { id: args.meId },
    select: { id: true, username: true },
  });
  if (!me) return null;

  const projects = await prisma.project.findMany({
    where: { ownerId: me.id },
    orderBy: { updatedAt: "desc" },
    select: {
      id: true,
      title: true,
      description: true,
      visibility: true,
      updatedAt: true,
    },
  });

  return {
    meUsername: me.username,
    projects,
  };
}

export async function getEditProjectPageData(args: { meId: string; projectId: string }) {
  const me = await prisma.user.findUnique({
    where: { id: args.meId },
    select: { id: true, username: true },
  });
  if (!me) return null;

  const project = await prisma.project.findUnique({
    where: { id: args.projectId },
    include: {
      visibilityExclusions: { include: { user: { select: { username: true } } } },
      topics: { include: { topic: { select: { name: true } } } },
    },
  });

  if (!project || project.ownerId !== me.id) {
    return { status: "not-found" as const };
  }

  const excludeText = project.visibilityExclusions.map((x) => x.user.username).join("\n");
  const topicsText = project.topics.map((t) => t.topic.name).join(", ");

  return {
    status: "ok" as const,
    meUsername: me.username,
    project,
    excludeText,
    topicsText,
  };
}

export async function getSpacePageData(args: { slug: string; viewerId: string | null }) {
  const space = await prisma.space.findUnique({
    where: { slug: args.slug },
    include: {
      owner: { select: { id: true, username: true, name: true } },
      members: {
        include: { user: { select: { id: true, username: true, name: true } } },
        orderBy: { createdAt: "desc" },
        take: 24,
      },
      follows: {
        include: { user: { select: { id: true, username: true, name: true } } },
        orderBy: { createdAt: "desc" },
        take: 24,
      },
      _count: { select: { members: true, follows: true } },
    },
  });

  if (!space) {
    return { status: "not-found" as const };
  }

  const viewerId = args.viewerId;
  const myMembership = viewerId
    ? await prisma.spaceMember.findFirst({
        where: { spaceId: space.id, userId: viewerId },
        select: { id: true, role: true },
      })
    : null;

  const isFollowing = viewerId
    ? Boolean(
        await prisma.spaceFollow.findFirst({
          where: { spaceId: space.id, userId: viewerId },
          select: { id: true },
        }),
      )
    : false;

  return {
    status: "ok" as const,
    space,
    myMembership,
    isFollowing,
    isOwner: myMembership?.role === "OWNER",
  };
}

export async function getManageSpacePageData(args: { slug: string; meId: string }) {
  const space = await prisma.space.findUnique({
    where: { slug: args.slug },
    include: {
      members: {
        include: { user: { select: { id: true, username: true, name: true } } },
        orderBy: [{ role: "asc" }, { createdAt: "asc" }],
      },
    },
  });

  if (!space) {
    return { status: "not-found" as const };
  }

  const members = space.members as Array<{
    id: string;
    userId: string;
    role: "OWNER" | "ADMIN" | "EDITOR" | "MEMBER";
    user: { id: string; username: string; name: string | null };
  }>;

  const isOwner = Boolean(members.find((m) => m.userId === args.meId && m.role === "OWNER"));
  if (!isOwner) {
    return { status: "not-allowed" as const };
  }

  return {
    status: "ok" as const,
    space,
    members,
  };
}

type ProfileReactionType = "LIKE" | "LOVE" | "CELEBRATE" | "SUPPORT" | "INSIGHTFUL" | "FUNNY";

export async function getProfilePageData(args: { username: string; viewerId: string | null }) {
  const profile = await prisma.user.findUnique({
    where: { username: args.username },
    include: {
      interests: { include: { topic: { select: { name: true } } } },
      topicFollows: { include: { topic: { select: { name: true } } } },
    },
  });

  if (!profile) {
    return { status: "not-found" as const };
  }

  const me = args.viewerId
    ? await prisma.user.findUnique({ where: { id: args.viewerId }, select: { id: true, username: true } })
    : null;

  const isMe = me?.id === profile.id;

  const isFollowing =
    me && !isMe
      ? Boolean(
          await prisma.userFollow.findFirst({
            where: { followerId: me.id, followingId: profile.id },
            select: { id: true },
          }),
        )
      : false;

  const friendship =
    me && !isMe
      ? await prisma.friendship.findFirst({
          where: {
            OR: [
              { requesterId: me.id, addresseeId: profile.id },
              { requesterId: profile.id, addresseeId: me.id },
            ],
          },
          select: { requesterId: true, addresseeId: true, status: true },
        })
      : null;

  const friends = await prisma.friendship.findMany({
    where: {
      status: "ACCEPTED",
      OR: [{ requesterId: profile.id }, { addresseeId: profile.id }],
    },
    select: {
      requesterId: true,
      addresseeId: true,
      requester: { select: { username: true, name: true } },
      addressee: { select: { username: true, name: true } },
    },
    orderBy: { updatedAt: "desc" },
    take: 24,
  });

  const friendUsers = friends
    .map((f) => (f.requesterId === profile.id ? f.addressee : f.requester))
    .filter((u) => u.username !== profile.username);

  const projects = await prisma.project.findMany({
    where: {
      ownerId: profile.id,
      OR: isMe
        ? undefined
        : me
          ? [
              { visibility: "PUBLIC" },
              { visibility: "PUBLIC_EXCEPT", visibilityExclusions: { none: { userId: me.id } } },
              ...(friendship?.status === "ACCEPTED" ? [{ visibility: "FRIENDS" } as const] : []),
            ]
          : [{ visibility: "PUBLIC" }, { visibility: "PUBLIC_EXCEPT" }],
    },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      title: true,
      description: true,
      liveUrl: true,
      repoUrl: true,
      coverImageUrl: true,
      imageUrls: true,
      createdAt: true,
      visibility: true,
      topics: { select: { topic: { select: { name: true } } } },
      likes: {
        where: { userId: me?.id ?? "" },
        select: { id: true, reaction: true },
      },
      comments: {
        where: { parentId: null },
        take: 2,
        orderBy: { createdAt: "desc" },
        include: {
          author: { select: { username: true, name: true } },
          _count: { select: { reactions: true, replies: true } },
          replies: {
            take: 2,
            orderBy: { createdAt: "desc" },
            include: {
              author: { select: { username: true, name: true } },
              _count: { select: { reactions: true } },
            },
          },
        },
      },
      _count: { select: { likes: true, comments: true } },
    },
  });

  const projectIds = projects.map((p) => p.id);
  const reactionGroups = projectIds.length
    ? await prisma.projectLike.groupBy({
        by: ["projectId", "reaction"],
        where: { projectId: { in: projectIds } },
        _count: { _all: true },
      })
    : [];

  const reactionByProjectId = new Map<string, Array<{ reaction: ProfileReactionType; count: number }>>();
  for (const g of reactionGroups) {
    const arr = reactionByProjectId.get(g.projectId) ?? [];
    arr.push({ reaction: g.reaction as ProfileReactionType, count: Number(g._count._all ?? 0) });
    reactionByProjectId.set(g.projectId, arr);
  }

  const topLevelProjectCommentGroups = projectIds.length
    ? await prisma.projectComment.groupBy({
        by: ["projectId"],
        where: { projectId: { in: projectIds }, parentId: null },
        _count: { _all: true },
      })
    : [];

  const topLevelProjectCommentCountByProjectId = new Map<string, number>();
  for (const g of topLevelProjectCommentGroups) {
    topLevelProjectCommentCountByProjectId.set(g.projectId, Number(g._count._all ?? 0));
  }

  const projectsUi = projects.map((p) => ({
    ...p,
    createdAt: p.createdAt.toISOString(),
  }));

  return {
    status: "ok" as const,
    profile,
    me,
    isMe,
    isFollowing,
    friendship,
    friendUsers,
    projects: projectsUi,
    reactionByProjectId: Object.fromEntries(reactionByProjectId.entries()),
    topLevelProjectCommentCountByProjectId: Object.fromEntries(topLevelProjectCommentCountByProjectId.entries()),
  };
}

export async function getHomeFeedData(args: { meId: string }) {
  const me = await prisma.user.findUnique({ where: { id: args.meId } });
  if (!me) return null;

  await graph.logEvent({ userId: me.id, type: "VIEW_FEED" });

  const recommendedIds = await graph.recommendPostIds(me.id, 25);
  const recommendedSet = new Set(recommendedIds);

  const friendships = await prisma.friendship.findMany({
    where: {
      status: "ACCEPTED",
      OR: [{ requesterId: me.id }, { addresseeId: me.id }],
    },
    select: { requesterId: true, addresseeId: true },
  });

  const friendIds = friendships.map((f) => (f.requesterId === me.id ? f.addresseeId : f.requesterId));
  const allowedAuthorIds = [me.id, ...friendIds];

  const following = await prisma.userFollow.findMany({
    where: { followerId: me.id },
    select: { followingId: true },
  });
  const followingIds = following.map((f) => f.followingId);
  const followingSet = new Set(followingIds);

  const myTopics = await prisma.user.findUnique({
    where: { id: me.id },
    select: {
      interests: { select: { topic: { select: { slug: true } } } },
      topicFollows: { select: { topic: { select: { slug: true } } } },
    },
  });

  const interestSlugs = new Set(myTopics?.interests.map((i) => i.topic.slug) ?? []);
  const followTopicSlugs = new Set(myTopics?.topicFollows.map((i) => i.topic.slug) ?? []);

  const recentPostLikes = await prisma.postLike.findMany({
    where: { userId: me.id },
    orderBy: { createdAt: "desc" },
    take: 50,
    select: {
      post: {
        select: {
          topics: { select: { topic: { select: { slug: true } } } },
        },
      },
    },
  });

  const recentPostComments = await prisma.postComment.findMany({
    where: { authorId: me.id },
    orderBy: { createdAt: "desc" },
    take: 50,
    select: {
      post: {
        select: {
          topics: { select: { topic: { select: { slug: true } } } },
        },
      },
    },
  });

  const activityCounts = new Map<string, number>();
  for (const x of [...recentPostLikes, ...recentPostComments]) {
    for (const t of x.post.topics) {
      activityCounts.set(t.topic.slug, (activityCounts.get(t.topic.slug) ?? 0) + 1);
    }
  }
  const activityTopSlugs = new Set(
    Array.from(activityCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10)
      .map(([slug]) => slug),
  );

  const now = new Date();

  const rawPosts = await prisma.post.findMany({
    where: {
      createdAt: { lte: now },
      OR: [
        { authorId: me.id, visibility: "PRIVATE" },
        { authorId: { in: allowedAuthorIds }, visibility: "FRIENDS" },
        { visibility: "PUBLIC" },
        { visibility: "PUBLIC_EXCEPT", visibilityExclusions: { none: { userId: me.id } } },
      ],
    },
    orderBy: { createdAt: "desc" },
    take: 200,
    include: {
      author: { select: { username: true, name: true, avatarUrl: true, headline: true } },
      project: { select: { id: true, title: true, ownerId: true } },
      repostOf: {
        include: {
          author: { select: { username: true, name: true, avatarUrl: true, headline: true } },
          project: { select: { id: true, title: true, ownerId: true } },
          topics: { include: { topic: { select: { name: true, slug: true } } } },
        },
      },
      topics: { include: { topic: { select: { name: true, slug: true } } } },
      likes: { where: { userId: me.id }, select: { id: true, reaction: true } },
      comments: {
        where: { parentId: null },
        take: 3,
        orderBy: { createdAt: "desc" },
        include: {
          author: { select: { username: true, name: true } },
          _count: { select: { reactions: true, replies: true } },
        },
      },
      _count: { select: { likes: true, comments: true } },
    },
  });

  type FeedPost = (typeof rawPosts)[number];

  const friendSet = new Set(friendIds);

  const posts = rawPosts
    .map((p) => {
      const topicSlugs = p.topics.map((t) => t.topic.slug);
      const interestMatches = topicSlugs.filter((s) => interestSlugs.has(s)).length;
      const followMatches = topicSlugs.filter((s) => followTopicSlugs.has(s)).length;
      const activityMatches = topicSlugs.filter((s) => activityTopSlugs.has(s)).length;

      const score =
        (friendSet.has(p.authorId) ? 100 : 0) +
        (followingSet.has(p.authorId) ? 50 : 0) +
        interestMatches * 30 +
        followMatches * 20 +
        activityMatches * 10 +
        (recommendedSet.has(p.id) ? 60 : 0);

      return { post: p, score };
    })
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return b.post.createdAt.getTime() - a.post.createdAt.getTime();
    })
    .slice(0, 50)
    .map((x) => x.post);

  const missingRecommended = recommendedIds
    .filter((id) => !posts.some((p) => p.id === id))
    .slice(0, 15);
  const extraRecommended =
    missingRecommended.length > 0
      ? await prisma.post.findMany({
          where: {
            id: { in: missingRecommended },
            createdAt: { lte: now },
            OR: [
              { authorId: me.id, visibility: "PRIVATE" },
              { authorId: { in: allowedAuthorIds }, visibility: "FRIENDS" },
              { visibility: "PUBLIC" },
              { visibility: "PUBLIC_EXCEPT", visibilityExclusions: { none: { userId: me.id } } },
            ],
          },
          include: {
            author: { select: { username: true, name: true, avatarUrl: true, headline: true } },
            project: { select: { id: true, title: true, ownerId: true } },
            repostOf: {
              include: {
                author: { select: { username: true, name: true, avatarUrl: true, headline: true } },
                project: { select: { id: true, title: true, ownerId: true } },
                topics: { include: { topic: { select: { name: true, slug: true } } } },
              },
            },
            topics: { include: { topic: { select: { name: true, slug: true } } } },
            likes: { where: { userId: me.id }, select: { id: true, reaction: true } },
            comments: {
              where: { parentId: null },
              take: 3,
              orderBy: { createdAt: "desc" },
              include: {
                author: { select: { username: true, name: true } },
                _count: { select: { reactions: true, replies: true } },
              },
            },
            _count: { select: { likes: true, comments: true } },
          },
        })
      : [];

  const extraById = new Map(extraRecommended.map((p) => [p.id, p] as const));
  const recommendedOrdered: FeedPost[] = recommendedIds
    .map((id): FeedPost | undefined => extraById.get(id) ?? posts.find((p) => p.id === id))
    .filter((p): p is FeedPost => Boolean(p));

  const merged: FeedPost[] = [...recommendedOrdered, ...posts.filter((p) => !recommendedSet.has(p.id))].slice(0, 50);

  const postIds = merged.map((p) => p.id);
  const reactionGroups = postIds.length
    ? await prisma.postLike.groupBy({
        by: ["postId", "reaction"],
        where: { postId: { in: postIds } },
        _count: { _all: true },
      })
    : [];
  const reactionByPostId = new Map<string, Array<{ reaction: DbReactionType; count: number }>>();
  for (const g of reactionGroups) {
    const arr = reactionByPostId.get(g.postId) ?? [];
    arr.push({ reaction: g.reaction, count: Number(g._count._all ?? 0) });
    reactionByPostId.set(g.postId, arr);
  }

  const topLevelCommentGroups = postIds.length
    ? await prisma.postComment.groupBy({
        by: ["postId"],
        where: { postId: { in: postIds }, parentId: null },
        _count: { _all: true },
      })
    : [];
  const topLevelCommentCountByPostId = new Map<string, number>();
  for (const g of topLevelCommentGroups) {
    topLevelCommentCountByPostId.set(g.postId, Number(g._count._all ?? 0));
  }

  return {
    me: { id: me.id, username: me.username, name: me.name, avatarUrl: me.avatarUrl },
    followingSet,
    merged,
    reactionByPostId,
    topLevelCommentCountByPostId,
  };
}

async function notify(args: {
  userId: string;
  type:
    | "FRIEND_REQUEST"
    | "FRIEND_ACCEPTED"
    | "FOLLOWED_YOU"
    | "POST_LIKED"
    | "POST_COMMENTED"
    | "POST_REPOSTED"
    | "POST_SHARED"
    | "PROJECT_LIKED"
    | "PROJECT_COMMENTED"
    | "DM";
  title: string;
  body?: string | null;
  href?: string | null;
  actorId?: string | null;
}) {
  await prisma.notification.create({
    data: {
      userId: args.userId,
      actorId: args.actorId ?? null,
      type: args.type,
      title: args.title,
      body: args.body ?? null,
      href: args.href ?? null,
    },
  });

  await publishRealtimeToUser(args.userId, { type: "unread:update" });
  await sendPushToUser(args.userId, {
    title: args.title,
    body: args.body ?? undefined,
    url: args.href ?? "/notifications",
  });
}

export async function sendDirectMessage(formData: FormData) {
  const me = await requireUser();
  const recipientId = String(formData.get("recipientId") ?? "").trim();
  const content = String(formData.get("content") ?? "").trim();
  const returnTo = String(formData.get("returnTo") ?? "").trim() || null;
  if (!recipientId) throw new Error("Missing recipientId");
  if (recipientId === me.id) throw new Error("Cannot message yourself");
  if (!content) throw new Error("Message is required");

  const recipient = await prisma.user.findUnique({
    where: { id: recipientId },
    select: { id: true, username: true, name: true },
  });
  if (!recipient) throw new Error("Recipient not found");

  await prisma.directMessage.create({
    data: {
      senderId: me.id,
      recipientId,
      content,
    },
  });

  await publishRealtimeToUser(recipientId, { type: "dm:new", fromUserId: me.id, toUserId: recipientId });
  await publishRealtimeToUser(me.id, { type: "dm:new", fromUserId: me.id, toUserId: recipientId });

  await sendPushToUser(recipientId, {
    title: `Message from @${me.username}`,
    body: content.slice(0, 120),
    url: `/messages/${me.username}`,
  });

  revalidatePath("/messages");
  revalidatePath(`/messages/${recipient.username}`);
  revalidatePath(`/messages/${me.username}`);
  redirect(returnTo ?? `/messages/${recipient.username}`);
}

export async function sendDirectMessageToMany(formData: FormData) {
  const me = await requireUser();
  const rawRecipients = String(formData.get("recipients") ?? "");
  const content = String(formData.get("content") ?? "").trim();
  const returnTo = String(formData.get("returnTo") ?? "").trim() || null;

  if (!content) throw new Error("Message is required");

  const usernames = splitUsernames(rawRecipients)
    .filter((u) => u !== me.username)
    .slice(0, 10);

  const unique = Array.from(new Set(usernames));
  if (unique.length === 0) throw new Error("Select at least one recipient");

  const recipients = await prisma.user.findMany({
    where: { username: { in: unique } },
    select: { id: true, username: true, name: true },
  });
  if (recipients.length === 0) throw new Error("Recipients not found");

  const now = new Date();
  await prisma.directMessage.createMany({
    data: recipients.map((r) => ({
      senderId: me.id,
      recipientId: r.id,
      content,
      createdAt: now,
    })),
  });

  await Promise.all(
    recipients.map((r) => publishRealtimeToUser(r.id, { type: "dm:new", fromUserId: me.id, toUserId: r.id })),
  );
  await Promise.all(
    recipients.map((r) => publishRealtimeToUser(me.id, { type: "dm:new", fromUserId: me.id, toUserId: r.id })),
  );

  await Promise.all(
    recipients.map((r) =>
      sendPushToUser(r.id, {
        title: `Message from @${me.username}`,
        body: content.slice(0, 120),
        url: `/messages/${me.username}`,
      }),
    ),
  );

  revalidatePath("/messages");

  const first = recipients[0];
  redirect(returnTo ?? `/messages/${first.username}`);
}

export async function markNotificationRead(formData: FormData) {
  const me = await requireUser();
  const id = String(formData.get("id") ?? "").trim();
  const returnTo = String(formData.get("returnTo") ?? "").trim() || null;
  if (!id) throw new Error("Missing id");

  await prisma.notification.updateMany({
    where: { id, userId: me.id, readAt: null },
    data: { readAt: new Date() },
  });

  await publishRealtimeToUser(me.id, { type: "unread:update" });

  revalidatePath("/notifications");
  redirect(returnTo ?? "/notifications");
}

export async function markAllNotificationsRead() {
  const me = await requireUser();
  await prisma.notification.updateMany({
    where: { userId: me.id, readAt: null },
    data: { readAt: new Date() },
  });

  await publishRealtimeToUser(me.id, { type: "unread:update" });
  revalidatePath("/notifications");
  redirect("/notifications");
}

export async function createProject(formData: FormData) {
  const me = await requireUser();

  const title = String(formData.get("title") ?? "").trim();
  const description = String(formData.get("description") ?? "").trim() || null;
  const liveUrl = String(formData.get("liveUrl") ?? "").trim() || null;
  const repoUrl = String(formData.get("repoUrl") ?? "").trim() || null;
  const coverImageUrlInput = String(formData.get("coverImageUrl") ?? "").trim() || null;
  const imageUrlsInput = splitUrls(String(formData.get("imageUrls") ?? ""));

  const coverImageUploadUrl = await saveUploadedFile({
    userId: me.id,
    kind: "images",
    file: formData.get("coverImageFile"),
  });

  const uploadedImages = await saveUploadedFiles({
    userId: me.id,
    kind: "images",
    files: formData.getAll("imageFiles"),
  });

  const coverImageUrl = coverImageUploadUrl ?? coverImageUrlInput;
  const imageUrls = [...uploadedImages, ...imageUrlsInput].slice(0, 10);

  const visibility = parseVisibility(formData.get("visibility"));
  const excludeUsernames = splitUsernames(String(formData.get("excludeUsernames") ?? ""));
  const excludeUserIds = await usernamesToUserIds(excludeUsernames);

  const topicNames = splitKeywords(String(formData.get("topics") ?? ""));
  const topicIds = await ensureTopics(topicNames);

  if (!title) throw new Error("Title is required");

  const project = await prisma.project.create({
    data: {
      ownerId: me.id,
      title,
      description,
      liveUrl,
      repoUrl,
      coverImageUrl,
      imageUrls,
      visibility,
      topics:
        topicIds.length > 0
          ? {
              createMany: {
                data: topicIds.map((topicId) => ({ topicId })),
                skipDuplicates: true,
              },
            }
          : undefined,
      visibilityExclusions:
        excludeUserIds.length > 0
          ? {
              createMany: {
                data: excludeUserIds.map((userId: string) => ({ userId })),
                skipDuplicates: true,
              },
            }
          : undefined,
    },
    select: { id: true, ownerId: true, createdAt: true },
  });

  await graph.upsertProject({ id: project.id, ownerId: project.ownerId, createdAt: project.createdAt });
  await graph.logEvent({
    userId: me.id,
    type: "CREATE_PROJECT",
    targetLabel: "Project",
    targetId: project.id,
    delta: 6,
  });

  revalidatePath(`/u/${me.username}`);
  await setToast("Project created");
  redirect(`/u/${me.username}`);
}

export async function createPost(formData: FormData) {
  const me = await requireUser();

  const content = String(formData.get("content") ?? "").trim();
  const videoUrlInput = String(formData.get("videoUrl") ?? "").trim() || null;
  const audioUrlInput = String(formData.get("audioUrl") ?? "").trim() || null;
  const imageUrlsInput = splitUrls(String(formData.get("imageUrls") ?? ""));
  const projectId = String(formData.get("projectId") ?? "").trim() || null;

  const scheduleAtRaw = String(formData.get("scheduleAt") ?? "").trim();
  const tzOffsetMinutesRaw = String(formData.get("tzOffsetMinutes") ?? "").trim();
  const tzOffsetMinutes = Number(tzOffsetMinutesRaw);
  const scheduledAt = scheduleAtRaw
    ? parseLocalDateTime(scheduleAtRaw, Number.isFinite(tzOffsetMinutes) ? tzOffsetMinutes : 0)
    : null;

  const uploadedImages = await saveUploadedFiles({
    userId: me.id,
    kind: "images",
    files: formData.getAll("imageFiles"),
  });

  const uploadedVideoUrl = await saveUploadedFile({
    userId: me.id,
    kind: "videos",
    file: formData.get("videoFile"),
  });

  const uploadedAudioUrl = await saveUploadedFile({
    userId: me.id,
    kind: "audio",
    file: formData.get("audioFile"),
  });

  const uploadedTextFileUrl = await saveUploadedFile({
    userId: me.id,
    kind: "files",
    file: formData.get("textFile"),
  });

  const textFile = formData.get("textFile");
  const attachmentName =
    typeof File !== "undefined" && textFile instanceof File && textFile.size > 0 ? textFile.name : null;
  const attachmentMime =
    typeof File !== "undefined" && textFile instanceof File && textFile.size > 0 ? textFile.type : null;

  const videoUrl = uploadedVideoUrl ?? videoUrlInput;
  const audioUrl = uploadedAudioUrl ?? audioUrlInput;
  const imageUrls = [...uploadedImages, ...imageUrlsInput].slice(0, 10);
  const attachmentUrl = uploadedTextFileUrl;

  const visibility = parseVisibility(formData.get("visibility"));
  const excludeUsernames = splitUsernames(String(formData.get("excludeUsernames") ?? ""));
  const excludeUserIds = await usernamesToUserIds(excludeUsernames);

  const topicNames = splitKeywords(String(formData.get("topics") ?? ""));
  const topicIds = await ensureTopics(topicNames);

  const hasAnyAttachment = Boolean(
    attachmentUrl || videoUrl || audioUrl || (Array.isArray(imageUrls) && imageUrls.length > 0),
  );
  if (!content && !hasAnyAttachment) throw new Error("Content is required");

  const now = new Date();
  const createdAt = scheduledAt && scheduledAt.getTime() > now.getTime() ? scheduledAt : null;

  const data: Prisma.PostUncheckedCreateInput = {
    authorId: me.id,
    content,
    imageUrls: attachmentUrl || videoUrl ? [] : imageUrls,
    videoUrl: attachmentUrl || imageUrls.length ? null : videoUrl,
    audioUrl,
    projectId,
    visibility,
    topics:
      topicIds.length > 0
        ? {
            createMany: {
              data: topicIds.map((topicId) => ({ topicId })),
              skipDuplicates: true,
            },
          }
        : undefined,
    visibilityExclusions:
      excludeUserIds.length > 0
        ? {
            createMany: {
              data: excludeUserIds.map((userId: string) => ({ userId })),
              skipDuplicates: true,
            },
          }
        : undefined,
  };

  if (createdAt) data.createdAt = createdAt;
  if (attachmentUrl) {
    data.attachmentUrl = attachmentUrl;
    if (attachmentName) data.attachmentName = attachmentName;
    if (attachmentMime) data.attachmentMime = attachmentMime;
  }

  const post = await prisma.post.create({
    data,
    select: { id: true, authorId: true, createdAt: true },
  });

  await graph.upsertPost({ id: post.id, authorId: post.authorId, createdAt: post.createdAt });
  await graph.logEvent({
    userId: me.id,
    type: "CREATE_POST",
    targetLabel: "Post",
    targetId: post.id,
    delta: 6,
  });

  if (!createdAt) {
    await broadcastRealtimeEvent({ type: "feed:new-post", postId: post.id, authorId: me.id });
  }

  revalidatePath("/");
  await setToast("Post created");
  redirect("/");
}

export async function deletePost(formData: FormData) {
  const me = await requireUser();
  const postId = String(formData.get("postId") ?? "").trim();
  if (!postId) throw new Error("Missing postId");

  const post = await prisma.post.findUnique({ where: { id: postId }, select: { authorId: true } });
  if (!post || post.authorId !== me.id) throw new Error("Not allowed");

  await prisma.post.delete({ where: { id: postId } });
  await graph.logEvent({ userId: me.id, type: "DELETE_POST", targetLabel: "Post", targetId: postId, delta: -2 });
  revalidatePath("/");
  await setToast("Post deleted");
  redirect("/");
}

export async function repostPost(formData: FormData) {
  const me = await requireUser();
  const postId = String(formData.get("postId") ?? "").trim();
  const returnTo = String(formData.get("returnTo") ?? "/").trim() || "/";
  const content = String(formData.get("content") ?? "").trim();
  if (!postId) throw new Error("Missing postId");

  const exists = await prisma.post.findUnique({
    where: { id: postId },
    select: { id: true, authorId: true, repostOfId: true },
  });
  if (!exists) throw new Error("Post not found");

  const originalPostId = exists.repostOfId ?? exists.id;

  const post = await prisma.post.create({
    data: {
      authorId: me.id,
      repostOfId: originalPostId,
      content,
      visibility: "PUBLIC",
    },
    select: { id: true, authorId: true, createdAt: true },
  });

  const original = await prisma.post.findUnique({ where: { id: originalPostId }, select: { authorId: true } });
  if (original && original.authorId !== me.id) {
    await notify({
      userId: original.authorId,
      actorId: me.id,
      type: "POST_REPOSTED",
      title: "Your post was reposted",
      body: `${me.name ?? me.username} reposted your post`,
      href: `/#post-${originalPostId}`,
    });
  }

  await graph.upsertPost({ id: post.id, authorId: post.authorId, createdAt: post.createdAt });
  await graph.logEvent({ userId: me.id, type: "CREATE_POST", targetLabel: "Post", targetId: post.id, delta: 2 });

  await broadcastRealtimeEvent({ type: "feed:new-post", postId: post.id, authorId: me.id });

  revalidatePath("/");
  await setToast("Reposted");
  redirect(returnTo);
}

export async function sharePost(postId: string) {
  const me = await requireUser();
  const id = String(postId ?? "").trim();
  if (!id) throw new Error("Missing postId");

  const post = await prisma.post.findUnique({ where: { id }, select: { id: true, authorId: true } });
  if (!post) throw new Error("Post not found");

  if (post.authorId !== me.id) {
    await notify({
      userId: post.authorId,
      actorId: me.id,
      type: "POST_SHARED",
      title: "Your post was shared",
      body: `${me.name ?? me.username} shared your post`,
      href: `/#post-${id}`,
    });
  }
}

export async function deleteProject(formData: FormData) {
  const me = await requireUser();
  const projectId = String(formData.get("projectId") ?? "").trim();
  if (!projectId) throw new Error("Missing projectId");

  const project = await prisma.project.findUnique({ where: { id: projectId }, select: { ownerId: true } });
  if (!project || project.ownerId !== me.id) throw new Error("Not allowed");

  await prisma.project.delete({ where: { id: projectId } });
  revalidatePath(`/u/${me.username}`);
  await setToast("Project deleted");
  redirect(`/u/${me.username}`);
}

export async function updatePost(postId: string, formData: FormData) {
  const me = await requireUser();
  if (!postId) throw new Error("Missing postId");

  const existing = await prisma.post.findUnique({ where: { id: postId }, select: { authorId: true } });
  if (!existing || existing.authorId !== me.id) throw new Error("Not allowed");

  const content = String(formData.get("content") ?? "").trim();
  if (!content) throw new Error("Content is required");

  const videoUrlInput = String(formData.get("videoUrl") ?? "").trim() || null;
  const audioUrlInput = String(formData.get("audioUrl") ?? "").trim() || null;
  const imageUrlsInput = splitUrls(String(formData.get("imageUrls") ?? ""));
  const projectId = String(formData.get("projectId") ?? "").trim() || null;

  const uploadedImages = await saveUploadedFiles({
    userId: me.id,
    kind: "images",
    files: formData.getAll("imageFiles"),
  });
  const uploadedVideoUrl = await saveUploadedFile({
    userId: me.id,
    kind: "videos",
    file: formData.get("videoFile"),
  });
  const uploadedAudioUrl = await saveUploadedFile({
    userId: me.id,
    kind: "audio",
    file: formData.get("audioFile"),
  });

  const videoUrl = uploadedVideoUrl ?? videoUrlInput;
  const audioUrl = uploadedAudioUrl ?? audioUrlInput;
  const imageUrls = [...uploadedImages, ...imageUrlsInput].slice(0, 10);

  const visibility = parseVisibility(formData.get("visibility"));
  const excludeUsernames = splitUsernames(String(formData.get("excludeUsernames") ?? ""));
  const excludeUserIds = await usernamesToUserIds(excludeUsernames);

  const topicNames = splitKeywords(String(formData.get("topics") ?? ""));
  const topicIds = await ensureTopics(topicNames);

  await prisma.$transaction([
    prisma.postVisibilityExclusion.deleteMany({ where: { postId } }),
    prisma.postTopic.deleteMany({ where: { postId } }),
    prisma.post.update({
      where: { id: postId },
      data: {
        content,
        imageUrls,
        videoUrl,
        audioUrl,
        projectId,
        visibility,
        topics:
          topicIds.length > 0
            ? {
                createMany: {
                  data: topicIds.map((topicId) => ({ topicId })),
                  skipDuplicates: true,
                },
              }
            : undefined,
        visibilityExclusions:
          excludeUserIds.length > 0
            ? {
                createMany: {
                  data: excludeUserIds.map((userId: string) => ({ userId })),
                  skipDuplicates: true,
                },
              }
            : undefined,
      },
    }),
  ]);

  const post = await prisma.post.findUnique({ where: { id: postId }, select: { id: true, authorId: true, createdAt: true } });
  if (post) {
    await graph.upsertPost({ id: post.id, authorId: post.authorId, createdAt: post.createdAt });
    await graph.logEvent({ userId: me.id, type: "UPDATE_POST", targetLabel: "Post", targetId: post.id, delta: 2 });
  }

  revalidatePath("/");
  await setToast("Post updated");
  redirect("/");
}

export async function updatePostContent(formData: FormData) {
  const me = await requireUser();
  const postId = String(formData.get("postId") ?? "").trim();
  const returnTo = String(formData.get("returnTo") ?? "/").trim() || "/";
  const content = String(formData.get("content") ?? "").trim();
  if (!postId) throw new Error("Missing postId");
  if (!content) throw new Error("Content is required");

  const existing = await prisma.post.findUnique({ where: { id: postId }, select: { authorId: true } });
  if (!existing || existing.authorId !== me.id) throw new Error("Not allowed");

  await prisma.post.update({ where: { id: postId }, data: { content } });

  revalidatePath("/");
  await setToast("Post updated");
  redirect(returnTo);
}

export async function updatePostComposer(formData: FormData) {
  const me = await requireUser();
  const postId = String(formData.get("postId") ?? "").trim();
  const returnTo = String(formData.get("returnTo") ?? "/").trim() || "/";
  const content = String(formData.get("content") ?? "").trim();
  if (!postId) throw new Error("Missing postId");
  if (!content) throw new Error("Content is required");

  const existing = await prisma.post.findUnique({
    where: { id: postId },
    select: { authorId: true, imageUrls: true },
  });
  if (!existing || existing.authorId !== me.id) throw new Error("Not allowed");

  const keepImageUrls = Array.from(formData.getAll("keepImageUrls")).map((x) => String(x ?? "").trim()).filter(Boolean);
  const allowedKeep = new Set(existing.imageUrls);
  const kept = keepImageUrls.filter((u) => allowedKeep.has(u));

  const uploadedImages = await saveUploadedFiles({
    userId: me.id,
    kind: "images",
    files: formData.getAll("imageFiles"),
  });

  const imageUrls = [...kept, ...uploadedImages].slice(0, 10);

  await prisma.post.update({
    where: { id: postId },
    data: { content, imageUrls },
  });

  revalidatePath("/");
  await setToast("Post updated");
  redirect(returnTo);
}

export async function updateProject(projectId: string, formData: FormData) {
  const me = await requireUser();
  if (!projectId) throw new Error("Missing projectId");

  const existing = await prisma.project.findUnique({ where: { id: projectId }, select: { ownerId: true } });
  if (!existing || existing.ownerId !== me.id) throw new Error("Not allowed");

  const title = String(formData.get("title") ?? "").trim();
  const description = String(formData.get("description") ?? "").trim() || null;
  const liveUrl = String(formData.get("liveUrl") ?? "").trim() || null;
  const repoUrl = String(formData.get("repoUrl") ?? "").trim() || null;

  const coverImageUrlInput = String(formData.get("coverImageUrl") ?? "").trim() || null;
  const imageUrlsInput = splitUrls(String(formData.get("imageUrls") ?? ""));

  if (!title) throw new Error("Title is required");

  const coverImageUploadUrl = await saveUploadedFile({
    userId: me.id,
    kind: "images",
    file: formData.get("coverImageFile"),
  });
  const uploadedImages = await saveUploadedFiles({
    userId: me.id,
    kind: "images",
    files: formData.getAll("imageFiles"),
  });

  const coverImageUrl = coverImageUploadUrl ?? coverImageUrlInput;
  const imageUrls = [...uploadedImages, ...imageUrlsInput].slice(0, 10);

  const visibility = parseVisibility(formData.get("visibility"));
  const excludeUsernames = splitUsernames(String(formData.get("excludeUsernames") ?? ""));
  const excludeUserIds = await usernamesToUserIds(excludeUsernames);

  const topicNames = splitKeywords(String(formData.get("topics") ?? ""));
  const topicIds = await ensureTopics(topicNames);

  await prisma.$transaction([
    prisma.projectVisibilityExclusion.deleteMany({ where: { projectId } }),
    prisma.projectTopic.deleteMany({ where: { projectId } }),
    prisma.project.update({
      where: { id: projectId },
      data: {
        title,
        description,
        liveUrl,
        repoUrl,
        coverImageUrl,
        imageUrls,
        visibility,
        topics:
          topicIds.length > 0
            ? {
                createMany: {
                  data: topicIds.map((topicId) => ({ topicId })),
                  skipDuplicates: true,
                },
              }
            : undefined,
        visibilityExclusions:
          excludeUserIds.length > 0
            ? {
                createMany: {
                  data: excludeUserIds.map((userId: string) => ({ userId })),
                  skipDuplicates: true,
                },
              }
            : undefined,
      },
    }),
  ]);

  const project = await prisma.project.findUnique({ where: { id: projectId }, select: { id: true, ownerId: true, createdAt: true } });
  if (project) {
    await graph.upsertProject({ id: project.id, ownerId: project.ownerId, createdAt: project.createdAt });
    await graph.logEvent({ userId: me.id, type: "UPDATE_PROJECT", targetLabel: "Project", targetId: project.id, delta: 2 });
  }

  revalidatePath(`/u/${me.username}`);
  await setToast("Project updated");
  redirect(`/u/${me.username}`);
}

export async function friendAction(formData: FormData) {
  const me = await requireUser();
  const targetUserId = String(formData.get("targetUserId") ?? "").trim();
  const action = String(formData.get("action") ?? "").trim();

  if (!targetUserId) throw new Error("Missing target user");
  if (targetUserId === me.id) throw new Error("Cannot friend yourself");

  const existing = await prisma.friendship.findFirst({
    where: {
      OR: [
        { requesterId: me.id, addresseeId: targetUserId },
        { requesterId: targetUserId, addresseeId: me.id },
      ],
    },
    select: { id: true, requesterId: true, addresseeId: true, status: true },
  });

  if (action === "request") {
    if (!existing) {
      await prisma.friendship.create({
        data: {
          requesterId: me.id,
          addresseeId: targetUserId,
        },
      });

      const targetUser = await prisma.user.findUnique({ where: { id: targetUserId }, select: { username: true } });
      await notify({
        userId: targetUserId,
        actorId: me.id,
        type: "FRIEND_REQUEST",
        title: "New friend request",
        body: `${me.username} sent you a friend request.`,
        href: targetUser ? `/u/${targetUser.username}` : null,
      });
      revalidatePath("/notifications");
    } else if (existing.status === "PENDING" && existing.requesterId === targetUserId) {
      await prisma.friendship.update({
        where: { id: existing.id },
        data: { status: "ACCEPTED" },
      });
    }
  } else if (action === "accept") {
    await prisma.friendship.updateMany({
      where: {
        requesterId: targetUserId,
        addresseeId: me.id,
        status: "PENDING",
      },
      data: { status: "ACCEPTED" },
    });

    await graph.friend(me.id, targetUserId);
    await graph.logEvent({ userId: me.id, type: "FRIEND_ACCEPT", targetLabel: "User", targetId: targetUserId, delta: 5 });

    await notify({
      userId: targetUserId,
      actorId: me.id,
      type: "FRIEND_ACCEPTED",
      title: "Friend request accepted",
      body: `${me.username} accepted your friend request.`,
      href: `/u/${me.username}`,
    });
    revalidatePath("/notifications");
  } else {
    throw new Error("Unknown action");
  }

  const target = await prisma.user.findUnique({ where: { id: targetUserId }, select: { username: true } });
  revalidatePath(target ? `/u/${target.username}` : "/");
  redirect(target ? `/u/${target.username}` : "/");
}

export async function toggleFollowUser(formData: FormData) {
  const me = await requireUser();
  const targetUserId = String(formData.get("targetUserId") ?? "").trim();
  const returnTo = String(formData.get("returnTo") ?? "").trim() || null;
  if (!targetUserId) throw new Error("Missing target user");
  if (targetUserId === me.id) throw new Error("Cannot follow yourself");

  const existing = await prisma.userFollow.findFirst({
    where: { followerId: me.id, followingId: targetUserId },
    select: { id: true },
  });

  if (existing) {
    await prisma.userFollow.delete({ where: { id: existing.id } });
    await graph.unfollowUser(me.id, targetUserId);
    await graph.logEvent({ userId: me.id, type: "UNFOLLOW_USER", targetLabel: "User", targetId: targetUserId, delta: -2 });
  } else {
    await prisma.userFollow.create({ data: { followerId: me.id, followingId: targetUserId } });
    await graph.followUser(me.id, targetUserId);
    await graph.logEvent({ userId: me.id, type: "FOLLOW_USER", targetLabel: "User", targetId: targetUserId, delta: 3 });
    await notify({
      userId: targetUserId,
      actorId: me.id,
      type: "FOLLOWED_YOU",
      title: "New follower",
      body: `${me.username} started following you.`,
      href: `/u/${me.username}`,
    });
    revalidatePath("/notifications");
  }

  const target = await prisma.user.findUnique({ where: { id: targetUserId }, select: { username: true } });
  revalidatePath("/");
  revalidatePath(returnTo ?? (target ? `/u/${target.username}` : "/"));
  redirect(returnTo ?? (target ? `/u/${target.username}` : "/"));
}

export async function updateMyProfile(formData: FormData) {
  const me = await requireUser();

  const name = String(formData.get("name") ?? "").trim() || null;
  const headline = String(formData.get("headline") ?? "").trim() || null;
  const bio = String(formData.get("bio") ?? "").trim() || null;
  const location = String(formData.get("location") ?? "").trim() || null;
  const websiteUrl = String(formData.get("websiteUrl") ?? "").trim() || null;
  const githubUrl = String(formData.get("githubUrl") ?? "").trim() || null;
  const linkedinUrl = String(formData.get("linkedinUrl") ?? "").trim() || null;
  const avatarUrl = String(formData.get("avatarUrl") ?? "").trim() || null;

  const skills = splitKeywords(String(formData.get("skills") ?? "")).slice(0, 30);
  const interestNames = splitKeywords(String(formData.get("interests") ?? "")).slice(0, 30);
  const followTopicNames = splitKeywords(String(formData.get("followTopics") ?? "")).slice(0, 30);

  const interestTopicIds = await ensureTopics(interestNames);
  const followTopicIds = await ensureTopics(followTopicNames);

  await prisma.$transaction([
    prisma.userInterest.deleteMany({ where: { userId: me.id } }),
    prisma.userTopicFollow.deleteMany({ where: { userId: me.id } }),
    prisma.user.update({
      where: { id: me.id },
      data: {
        name,
        headline,
        bio,
        location,
        websiteUrl,
        githubUrl,
        linkedinUrl,
        avatarUrl,
        skills,
      },
    }),
    ...(interestTopicIds.length > 0
      ? [
          prisma.userInterest.createMany({
            data: interestTopicIds.map((topicId) => ({ userId: me.id, topicId })),
            skipDuplicates: true,
          }),
        ]
      : []),
    ...(followTopicIds.length > 0
      ? [
          prisma.userTopicFollow.createMany({
            data: followTopicIds.map((topicId) => ({ userId: me.id, topicId })),
            skipDuplicates: true,
          }),
        ]
      : []),
  ]);

  await graph.upsertUser({ id: me.id, username: me.username });

  revalidatePath("/");
  revalidatePath(`/u/${me.username}`);
  await setToast("Profile updated");
  redirect(`/u/${me.username}`);
}

export async function togglePostLike(formData: FormData) {
  const me = await requireUser();
  const postId = String(formData.get("postId") ?? "").trim();
  const returnTo = String(formData.get("returnTo") ?? "").trim() || null;
  if (!postId) throw new Error("Missing postId");
  await assertCanViewPost(me.id, postId);

  const reaction = parseReaction(formData.get("reaction"));


  const existing = await prisma.postLike.findUnique({
    where: { postId_userId: { postId, userId: me.id } },
    select: { id: true, reaction: true },
  });

  // Backward compatible: if no reaction provided, toggle LIKE/unlike.
  const nextReaction: ReactionType = reaction ?? "LIKE";

  if (existing) {
    if (existing.reaction === nextReaction) {
      await prisma.postLike.delete({ where: { id: existing.id } });
      await graph.unlikePost(me.id, postId);
      await graph.logEvent({ userId: me.id, type: "UNLIKE_POST", targetLabel: "Post", targetId: postId, delta: -3 });
    } else {
      await prisma.postLike.update({ where: { id: existing.id }, data: { reaction: nextReaction } });
    }
  } else {
    await prisma.postLike.create({ data: { postId, userId: me.id, reaction: nextReaction } });
    await graph.likePost(me.id, postId);
    await graph.logEvent({ userId: me.id, type: "LIKE_POST", targetLabel: "Post", targetId: postId, delta: 5 });

    const post = await prisma.post.findUnique({ where: { id: postId }, select: { authorId: true } });
    if (post?.authorId && post.authorId !== me.id) {
      await notify({
        userId: post.authorId,
        actorId: me.id,
        type: "POST_LIKED",
        title: "New reaction to your post",
        body: `${me.username} reacted to your post.`,
        href: "/",
      });
      revalidatePath("/notifications");
    }
  }

  revalidatePath(returnTo ?? "/");
  redirect(returnTo ?? "/");
}

export async function addPostComment(formData: FormData) {
  const me = await requireUser();
  const postId = String(formData.get("postId") ?? "").trim();
  const content = String(formData.get("content") ?? "").trim();
  const returnTo = String(formData.get("returnTo") ?? "").trim() || null;
  const parentCommentId = String(formData.get("parentCommentId") ?? "").trim() || null;
  if (!postId) throw new Error("Missing postId");
  if (!content) throw new Error("Comment is required");
  await assertCanViewPost(me.id, postId);

  if (parentCommentId) {
    const parent = await prisma.postComment.findUnique({ where: { id: parentCommentId }, select: { postId: true } });
    if (!parent || parent.postId !== postId) throw new Error("Invalid parent comment");
  }

  await prisma.postComment.create({
    data: { postId, authorId: me.id, content, parentId: parentCommentId },
  });

  await graph.commentPost(me.id, postId);
  await graph.logEvent({ userId: me.id, type: "COMMENT_POST", targetLabel: "Post", targetId: postId, delta: 4 });

  const post = await prisma.post.findUnique({ where: { id: postId }, select: { authorId: true } });
  if (post?.authorId && post.authorId !== me.id) {
    await notify({
      userId: post.authorId,
      actorId: me.id,
      type: "POST_COMMENTED",
      title: "New comment on your post",
      body: content.slice(0, 140),
      href: "/",
    });
    revalidatePath("/notifications");
  }

  revalidatePath(returnTo ?? "/");
  redirect(returnTo ?? "/");
}

export async function togglePostCommentReaction(formData: FormData) {
  const me = await requireUser();
  const commentId = String(formData.get("commentId") ?? "").trim();
  const returnTo = String(formData.get("returnTo") ?? "").trim() || null;
  const reaction = parseReaction(formData.get("reaction"));
  if (!commentId) throw new Error("Missing commentId");
  if (!reaction) throw new Error("Invalid reaction");

  const comment = await prisma.postComment.findUnique({ where: { id: commentId }, select: { postId: true } });
  if (!comment) throw new Error("Comment not found");
  await assertCanViewPost(me.id, comment.postId);

  const existing = await prisma.postCommentReaction.findUnique({
    where: { commentId_userId: { commentId, userId: me.id } },
    select: { id: true, reaction: true },
  });

  if (!existing) {
    await prisma.postCommentReaction.create({ data: { commentId, userId: me.id, reaction } });
  } else if (existing.reaction === reaction) {
    await prisma.postCommentReaction.delete({ where: { id: existing.id } });
  } else {
    await prisma.postCommentReaction.update({ where: { id: existing.id }, data: { reaction } });
  }

  revalidatePath(returnTo ?? "/");
  redirect(returnTo ?? "/");
}

export async function toggleProjectLike(formData: FormData) {
  const me = await requireUser();
  const projectId = String(formData.get("projectId") ?? "").trim();
  const returnTo = String(formData.get("returnTo") ?? "").trim() || null;
  if (!projectId) throw new Error("Missing projectId");
  await assertCanViewProject(me.id, projectId);

  const reaction = parseReaction(formData.get("reaction"));


  const existing = await prisma.projectLike.findUnique({
    where: { projectId_userId: { projectId, userId: me.id } },
    select: { id: true, reaction: true },
  });

  const nextReaction: ReactionType = reaction ?? "LIKE";

  if (existing) {
    if (existing.reaction === nextReaction) {
      await prisma.projectLike.delete({ where: { id: existing.id } });
      await graph.unlikeProject(me.id, projectId);
      await graph.logEvent({ userId: me.id, type: "UNLIKE_PROJECT", targetLabel: "Project", targetId: projectId, delta: -3 });
    } else {
      await prisma.projectLike.update({ where: { id: existing.id }, data: { reaction: nextReaction } });
    }
  } else {
    await prisma.projectLike.create({ data: { projectId, userId: me.id, reaction: nextReaction } });
    await graph.likeProject(me.id, projectId);
    await graph.logEvent({ userId: me.id, type: "LIKE_PROJECT", targetLabel: "Project", targetId: projectId, delta: 5 });

    const project = await prisma.project.findUnique({ where: { id: projectId }, select: { ownerId: true } });
    if (project?.ownerId && project.ownerId !== me.id) {
      await notify({
        userId: project.ownerId,
        actorId: me.id,
        type: "PROJECT_LIKED",
        title: "New reaction to your project",
        body: `${me.username} reacted to your project.`,
        href: `/u/${me.username}`,
      });
      revalidatePath("/notifications");
    }
  }

  revalidatePath(returnTo ?? `/u/${me.username}`);
  redirect(returnTo ?? `/u/${me.username}`);
}

export async function addProjectComment(formData: FormData) {
  const me = await requireUser();
  const projectId = String(formData.get("projectId") ?? "").trim();
  const content = String(formData.get("content") ?? "").trim();
  const returnTo = String(formData.get("returnTo") ?? "").trim() || null;
  const parentCommentId = String(formData.get("parentCommentId") ?? "").trim() || null;
  if (!projectId) throw new Error("Missing projectId");
  if (!content) throw new Error("Comment is required");
  await assertCanViewProject(me.id, projectId);

  if (parentCommentId) {
    const parent = await prisma.projectComment.findUnique({ where: { id: parentCommentId }, select: { projectId: true } });
    if (!parent || parent.projectId !== projectId) throw new Error("Invalid parent comment");
  }

  await prisma.projectComment.create({
    data: { projectId, authorId: me.id, content, parentId: parentCommentId },
  });

  await graph.commentProject(me.id, projectId);
  await graph.logEvent({ userId: me.id, type: "COMMENT_PROJECT", targetLabel: "Project", targetId: projectId, delta: 4 });

  const project = await prisma.project.findUnique({ where: { id: projectId }, select: { ownerId: true } });
  if (project?.ownerId && project.ownerId !== me.id) {
    await notify({
      userId: project.ownerId,
      actorId: me.id,
      type: "PROJECT_COMMENTED",
      title: "New comment on your project",
      body: content.slice(0, 140),
      href: `/u/${me.username}`,
    });
    revalidatePath("/notifications");
  }

  revalidatePath(returnTo ?? `/u/${me.username}`);
  redirect(returnTo ?? `/u/${me.username}`);
}

export async function toggleProjectCommentReaction(formData: FormData) {
  const me = await requireUser();
  const commentId = String(formData.get("commentId") ?? "").trim();
  const returnTo = String(formData.get("returnTo") ?? "").trim() || null;
  const reaction = parseReaction(formData.get("reaction"));
  if (!commentId) throw new Error("Missing commentId");
  if (!reaction) throw new Error("Invalid reaction");

  const comment = await prisma.projectComment.findUnique({ where: { id: commentId }, select: { projectId: true } });
  if (!comment) throw new Error("Comment not found");
  await assertCanViewProject(me.id, comment.projectId);

  const existing = await prisma.projectCommentReaction.findUnique({
    where: { commentId_userId: { commentId, userId: me.id } },
    select: { id: true, reaction: true },
  });

  if (!existing) {
    await prisma.projectCommentReaction.create({ data: { commentId, userId: me.id, reaction } });
  } else if (existing.reaction === reaction) {
    await prisma.projectCommentReaction.delete({ where: { id: existing.id } });
  } else {
    await prisma.projectCommentReaction.update({ where: { id: existing.id }, data: { reaction } });
  }

  revalidatePath(returnTo ?? `/u/${me.username}`);
  redirect(returnTo ?? `/u/${me.username}`);
}

async function uniqueSpaceSlug(base: string) {
  let slug = slugify(base);
  if (!slug) slug = "space";
  const existing = await prisma.space.findUnique({ where: { slug }, select: { id: true } });
  if (!existing) return slug;
  return `${slug}-${meSuffix()}`;
}

function meSuffix() {
  return Math.random().toString(36).slice(2, 8);
}

export async function createSpace(formData: FormData) {
  const me = await requireUser();

  const name = String(formData.get("name") ?? "").trim();
  const type = String(formData.get("type") ?? "PAGE").trim();
  const description = String(formData.get("description") ?? "").trim() || null;
  const avatarUrl = String(formData.get("avatarUrl") ?? "").trim() || null;
  const coverImageUrl = String(formData.get("coverImageUrl") ?? "").trim() || null;

  if (!name) throw new Error("Name is required");
  if (type !== "PAGE" && type !== "GROUP") throw new Error("Invalid type");

  const slug = await uniqueSpaceSlug(name);

  const space = await prisma.space.create({
    data: {
      ownerId: me.id,
      type: type as "PAGE" | "GROUP",
      name,
      slug,
      description,
      avatarUrl,
      coverImageUrl,
      members: {
        create: {
          userId: me.id,
          role: "OWNER",
        },
      },
    },
    select: { id: true, slug: true, name: true, type: true },
  });

  await graph.upsertUser({ id: me.id, username: me.username });
  await graph.upsertSpace({ id: space.id, slug: space.slug, name: space.name, type: space.type });
  await graph.joinSpace(me.id, space.id);

  revalidatePath("/");
  await setToast("Space created");
  redirect(`/spaces/${space.slug}`);
}

async function requireSpaceBySlug(slug: string) {
  const space = await prisma.space.findUnique({ where: { slug } });
  if (!space) throw new Error("Space not found");
  return space;
}

async function requireSpaceOwner(meId: string, spaceId: string) {
  const membership = await prisma.spaceMember.findFirst({
    where: { spaceId, userId: meId, role: "OWNER" },
    select: { id: true },
  });
  if (!membership) throw new Error("Not allowed");
}

export async function toggleSpaceFollow(formData: FormData) {
  const me = await requireUser();
  const slug = String(formData.get("slug") ?? "").trim();
  const returnTo = String(formData.get("returnTo") ?? "").trim() || null;
  if (!slug) throw new Error("Missing slug");

  const space = await requireSpaceBySlug(slug);
  const existing = await prisma.spaceFollow.findFirst({
    where: { spaceId: space.id, userId: me.id },
    select: { id: true },
  });

  if (existing) {
    await prisma.spaceFollow.delete({ where: { id: existing.id } });
  } else {
    await prisma.spaceFollow.create({ data: { spaceId: space.id, userId: me.id } });
    await graph.followSpace(me.id, space.id);
  }

  revalidatePath(returnTo ?? `/spaces/${slug}`);
  redirect(returnTo ?? `/spaces/${slug}`);
}

export async function toggleSpaceMembership(formData: FormData) {
  const me = await requireUser();
  const slug = String(formData.get("slug") ?? "").trim();
  const returnTo = String(formData.get("returnTo") ?? "").trim() || null;
  if (!slug) throw new Error("Missing slug");

  const space = await requireSpaceBySlug(slug);
  const existing = await prisma.spaceMember.findFirst({
    where: { spaceId: space.id, userId: me.id },
    select: { id: true, role: true },
  });

  if (existing) {
    if (existing.role === "OWNER") throw new Error("Owner cannot leave the space");
    await prisma.spaceMember.delete({ where: { id: existing.id } });
  } else {
    await prisma.spaceMember.create({ data: { spaceId: space.id, userId: me.id, role: "MEMBER" } });
    await graph.joinSpace(me.id, space.id);
  }

  revalidatePath(returnTo ?? `/spaces/${slug}`);
  redirect(returnTo ?? `/spaces/${slug}`);
}

export async function addSpaceMember(formData: FormData) {
  const me = await requireUser();
  const slug = String(formData.get("slug") ?? "").trim();
  const username = String(formData.get("username") ?? "").trim().replace(/^@/, "");
  const role = String(formData.get("role") ?? "MEMBER").trim();
  if (!slug) throw new Error("Missing slug");
  if (!username) throw new Error("Missing username");
  if (!["ADMIN", "EDITOR", "MEMBER"].includes(role)) throw new Error("Invalid role");

  const space = await requireSpaceBySlug(slug);
  await requireSpaceOwner(me.id, space.id);

  const user = await prisma.user.findUnique({ where: { username }, select: { id: true, username: true } });
  if (!user) throw new Error("User not found");

  await prisma.spaceMember.upsert({
    where: { spaceId_userId: { spaceId: space.id, userId: user.id } },
    create: { spaceId: space.id, userId: user.id, role: role as "ADMIN" | "EDITOR" | "MEMBER" },
    update: { role: role as "ADMIN" | "EDITOR" | "MEMBER" },
  });

  await graph.upsertUser({ id: user.id, username: user.username });
  await graph.upsertSpace({ id: space.id, slug: space.slug, name: space.name, type: space.type });
  await graph.joinSpace(user.id, space.id);

  revalidatePath(`/spaces/${slug}/manage`);
  redirect(`/spaces/${slug}/manage`);
}

export async function removeSpaceMember(formData: FormData) {
  const me = await requireUser();
  const slug = String(formData.get("slug") ?? "").trim();
  const memberId = String(formData.get("memberId") ?? "").trim();
  if (!slug) throw new Error("Missing slug");
  if (!memberId) throw new Error("Missing memberId");

  const space = await requireSpaceBySlug(slug);
  await requireSpaceOwner(me.id, space.id);

  const member = await prisma.spaceMember.findUnique({ where: { id: memberId }, select: { role: true, spaceId: true } });
  if (!member || member.spaceId !== space.id) throw new Error("Not allowed");
  if (member.role === "OWNER") throw new Error("Cannot remove owner");

  await prisma.spaceMember.delete({ where: { id: memberId } });
  revalidatePath(`/spaces/${slug}/manage`);
  redirect(`/spaces/${slug}/manage`);
}
