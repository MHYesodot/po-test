import { getServerSession } from "next-auth";
import { z } from "zod";

import { authOptions } from "@/lib/auth";
import { createApiResponder } from "@/lib/observability/http";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";

function normalizeHandle(value: string) {
  return value.trim().replace(/^@+/, "").toLowerCase().slice(0, 50);
}

export async function GET(req: Request) {
  const api = createApiResponder(req, "GET");

  const session = await getServerSession(authOptions);
  const email = session?.user?.email;
  if (!email) return api.json({ error: "unauthorized" }, 401);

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

  const user = await prisma.user.findUnique({
    where: { username: handle },
    select: { id: true, username: true },
  });

  if (!user) {
    return api.json({ error: "not_found" }, 404);
  }

  return api.json({ user }, 200);
}
