import { getServerSession } from "next-auth";

import { authOptions } from "@/lib/auth";
import { publishRealtimeToUser } from "@/lib/realtimePublish";
import { createApiResponder } from "@/lib/observability/http";
import { getSessionUser } from "@/lib/userDirectory";
import { markMessageRead } from "@/lib/internalMessagesQueries";

export const runtime = "nodejs";

export async function POST(req: Request) {
  const api = createApiResponder(req, "POST");

  try {
    const session = await getServerSession(authOptions);
    const me = getSessionUser(session);
    if (!me?.id) return api.json({ ok: false }, 401);

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return api.json({ ok: false }, 400);
    }

    const messageId = String((body as { messageId?: unknown })?.messageId ?? "").trim();
    if (!messageId) return api.json({ ok: false }, 400);

    await markMessageRead({ meId: me.id, messageId });

    await publishRealtimeToUser(me.id, { type: "unread:update" });

    return api.json({ ok: true }, 200);
  } catch (err: unknown) {
    return api.error(err, 500, { ok: false });
  }
}
