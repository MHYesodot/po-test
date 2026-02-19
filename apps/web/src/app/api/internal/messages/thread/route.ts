import { getServerSession } from "next-auth";

import { authOptions } from "@/lib/auth";
import { createApiResponder } from "@/lib/observability/http";
import { getSessionUser } from "@/lib/userDirectory";
import { getMeUser, listThreadMessages, resolveUserForThread } from "@/lib/internalMessagesQueries";

export const runtime = "nodejs";

export async function GET(req: Request) {
  const api = createApiResponder(req, "GET");

  try {
    const session = await getServerSession(authOptions);
    const me = getSessionUser(session);
    if (!me?.id) return api.json({ ok: false }, 401);

    const otherIdRaw = String(api.url.searchParams.get("otherId") ?? "").trim();
    const usernameRaw = String(api.url.searchParams.get("username") ?? "").trim();
    const afterRaw = api.url.searchParams.get("after");

    if (!otherIdRaw && !usernameRaw) return api.json({ ok: false }, 400);

    const other = await resolveUserForThread({
      otherId: otherIdRaw || null,
      username: usernameRaw || null,
    });

    if (!other) return api.json({ ok: false }, 404);
    if (other.id === me.id) return api.json({ ok: false }, 400);

    let after: Date | null = null;
    if (afterRaw) {
      const d = new Date(String(afterRaw));
      if (Number.isFinite(d.getTime())) after = d;
    }

    const messages = await listThreadMessages({ meId: me.id, otherId: other.id, after });

    const meUser = await getMeUser({ meId: me.id });

    return api.json(
      {
        ok: true,
        me: { id: me.id, username: me.username ?? null },
        meUser: meUser ?? { username: me.username ?? "", name: null, avatarUrl: null },
        other,
        messages: messages.map((m) => ({
          id: m.id,
          senderId: m.senderId,
          recipientId: m.recipientId,
          content: m.content,
          attachmentUrl: m.attachmentUrl,
          attachmentName: m.attachmentName,
          attachmentMime: m.attachmentMime,
          createdAt: m.createdAt.toISOString(),
          readAt: m.readAt ? m.readAt.toISOString() : null,
        })),
      },
      200,
    );
  } catch (err: unknown) {
    return api.error(err, 500, { ok: false });
  }
}
