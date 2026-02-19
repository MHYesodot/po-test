import { getServerSession } from "next-auth";

import { authOptions } from "@/lib/auth";
import { createApiResponder } from "@/lib/observability/http";
import { createReactionComment } from "@/lib/postProjectEngagementQueries";
import { getSessionUser } from "@/lib/userDirectory";

export async function POST(req: Request) {
  const api = createApiResponder(req, "POST");
  const session = await getServerSession(authOptions);
  const me = getSessionUser(session);
  if (!me?.id) return api.json({ error: "Unauthorized" }, 401);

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
  const created = await createReactionComment({
    authorId: me.id,
    targetType,
    likeId,
    content,
  });
  if (!created) return api.json({ error: "Reaction not found" }, 404);

  return api.json(created, 200);
}
