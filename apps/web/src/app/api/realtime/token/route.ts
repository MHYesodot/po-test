import { getServerSession } from "next-auth";

import { authOptions } from "@/lib/auth";
import { createApiResponder } from "@/lib/observability/http";
import { createRealtimeToken } from "@/lib/realtimeToken";
import { getSessionUser } from "@/lib/userDirectory";

export async function GET(req: Request) {
  const api = createApiResponder(req, "GET");
  const session = await getServerSession(authOptions);
  const me = getSessionUser(session);
  if (!me?.id) {
    return api.json({ error: "Unauthorized" }, 401);
  }

  const secret = process.env.REALTIME_SECRET;
  if (!secret) {
    return api.json({ error: "Server misconfigured" }, 500);
  }

  const ttlMs = 5 * 60 * 1000;
  const token = createRealtimeToken({ userId: me.id, exp: Date.now() + ttlMs }, secret);

  return api.json({ token }, 200);
}
