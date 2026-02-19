import { getServerSession } from "next-auth";
import { z } from "zod";

import { authOptions } from "@/lib/auth";
import { createApiResponder } from "@/lib/observability/http";
import { resolveUserByUsername } from "@/lib/typeaheadQueries";
import { getSessionUser } from "@/lib/userDirectory";

export const runtime = "nodejs";

function normalizeHandle(value: string) {
  return value.trim().replace(/^@+/, "").toLowerCase().slice(0, 50);
}

export async function GET(req: Request) {
  const api = createApiResponder(req, "GET");

  const session = await getServerSession(authOptions);
  const me = getSessionUser(session);
  if (!me?.id) return api.json({ error: "unauthorized" }, 401);

  const url = new URL(req.url);

  const querySchema = z.object({
    handle: z.string().min(1).max(50),
  });

  const parsed = querySchema.safeParse({ handle: url.searchParams.get("handle") ?? "" });
  if (!parsed.success) {
    return api.json({ error: "invalid_request", details: parsed.error.issues }, 400);
  }

  const handle = normalizeHandle(parsed.data.handle);
  if (!handle) {
    return api.json({ error: "invalid_request" }, 400);
  }

  const user = await resolveUserByUsername({ username: handle });

  if (!user) {
    return api.json({ error: "not_found" }, 404);
  }

  return api.json({ user }, 200);
}
