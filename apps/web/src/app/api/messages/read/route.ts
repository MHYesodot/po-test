import { getServerSession } from "next-auth";

import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { publishRealtimeToUser } from "@/lib/realtimePublish";
import { createApiResponder } from "@/lib/observability/http";

export async function POST(req: Request) {
  const api = createApiResponder(req, "POST");

  try {
    const session = await getServerSession(authOptions);
    const email = session?.user?.email;
    if (!email) return api.json({ ok: false }, 401);

    const me = await prisma.user.findUnique({ where: { email }, select: { id: true } });
    if (!me) return api.json({ ok: false }, 401);

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return api.json({ ok: false }, 400);
    }

    const messageId = String((body as { messageId?: unknown })?.messageId ?? "").trim();
    if (!messageId) return api.json({ ok: false }, 400);

    await prisma.directMessage.updateMany({
      where: { id: messageId, recipientId: me.id, readAt: null },
      data: { readAt: new Date() },
    });

    await publishRealtimeToUser(me.id, { type: "unread:update" });

    return api.json({ ok: true }, 200);
  } catch (err: unknown) {
    return api.error(err, 500, { ok: false });
  }
}
