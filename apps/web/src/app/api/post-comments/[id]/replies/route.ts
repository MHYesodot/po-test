import { getServerSession } from "next-auth";

import { authOptions } from "@/lib/auth";
import { createApiResponder } from "@/lib/observability/http";
import {
  canViewPost,
  getPostIdForComment,
  listPostRepliesPage,
} from "@/lib/postProjectEngagementQueries";
import { getSessionUser } from "@/lib/userDirectory";

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const api = createApiResponder(req, "GET");
  const { id } = await ctx.params;
  const session = await getServerSession(authOptions);
  const me = getSessionUser(session);
  if (!me?.id) return api.json({ error: "Unauthorized" }, 401);

  const postId = await getPostIdForComment(id);
  if (!postId) return api.json({ error: "Not found" }, 404);

  const ok = await canViewPost(me.id, postId);
  if (!ok) return api.json({ error: "Not allowed" }, 403);

  const url = new URL(req.url);
  const take = Math.min(Math.max(Number(url.searchParams.get("take") ?? 20), 1), 50);
  const cursor = url.searchParams.get("cursor");

  const { items, nextCursor } = await listPostRepliesPage({
    parentId: id,
    take,
    cursor,
  });

  return api.json({ items, nextCursor }, 200);
}
