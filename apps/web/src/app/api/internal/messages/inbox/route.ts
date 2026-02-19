import { getServerSession } from "next-auth";

import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { createApiResponder } from "@/lib/observability/http";
import { getSessionUser } from "@/lib/userDirectory";

export const runtime = "nodejs";

type LatestRow = {
  id: string;
  content: string;
  createdAt: Date;
  senderId: string;
  recipientId: string;
  sender: { username: string; name: string | null; avatarUrl: string | null };
  recipient: { username: string; name: string | null; avatarUrl: string | null };
};

export async function GET(req: Request) {
  const api = createApiResponder(req, "GET");

  try {
    const session = await getServerSession(authOptions);
    const me = getSessionUser(session);
    if (!me?.id || !me.username) return api.json({ ok: false }, 401);

    const latest: LatestRow[] = await prisma.directMessage.findMany({
      where: {
        OR: [{ senderId: me.id }, { recipientId: me.id }],
      },
      orderBy: { createdAt: "desc" },
      take: 200,
      select: {
        id: true,
        content: true,
        createdAt: true,
        senderId: true,
        recipientId: true,
        sender: { select: { username: true, name: true, avatarUrl: true } },
        recipient: { select: { username: true, name: true, avatarUrl: true } },
      },
    });

    const byUser = new Map<
      string,
      {
        other: { username: string; name: string | null; avatarUrl: string | null };
        content: string;
        createdAt: Date;
      }
    >();

    for (const m of latest) {
      const isSender = m.senderId === me.id;
      const other = isSender ? m.recipient : m.sender;
      if (!byUser.has(other.username)) {
        byUser.set(other.username, {
          other,
          content: m.content,
          createdAt: m.createdAt,
        });
      }
    }

    const threads = Array.from(byUser.values()).sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());

    return api.json(
      {
        ok: true,
        me: { id: me.id, username: me.username },
        threads: threads.map((t) => ({
          other: t.other,
          content: t.content,
          createdAt: t.createdAt.toISOString(),
        })),
      },
      200,
    );
  } catch (err: unknown) {
    return api.error(err, 500, { ok: false });
  }
}
