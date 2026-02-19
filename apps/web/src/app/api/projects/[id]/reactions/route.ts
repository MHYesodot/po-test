import { getServerSession } from "next-auth";

import { authOptions } from "@/lib/auth";
import { createApiResponder } from "@/lib/observability/http";
import { canViewProject, listProjectReactionsPage } from "@/lib/postProjectEngagementQueries";
import { getSessionUser } from "@/lib/userDirectory";

export async function GET(
  req: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  const api = createApiResponder(req, "GET");
  const { id } = await ctx.params;
  const session = await getServerSession(authOptions);
  const me = getSessionUser(session);
  if (!me?.id) return api.json({ error: "Unauthorized" }, 401);

  const ok = await canViewProject(me.id, id);
  if (!ok) return api.json({ error: "Not allowed" }, 403);

  const url = new URL(req.url);
  const take = Math.min(Math.max(Number(url.searchParams.get("take") ?? 20), 1), 50);
  const cursor = url.searchParams.get("cursor");

  const { items, nextCursor } = await listProjectReactionsPage({
    projectId: id,
    take,
    cursor,
  });

  return api.json({ items, nextCursor }, 200);
}
