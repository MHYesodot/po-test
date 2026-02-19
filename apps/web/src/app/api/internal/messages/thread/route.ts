import { getServerSession } from "next-auth";

import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { createApiResponder } from "@/lib/observability/http";
import { getSessionUser } from "@/lib/userDirectory";

export const runtime = "nodejs";

type ThreadMessageRow = {
  id: string;
  senderId: string;
  recipientId: string;
  content: string;
  attachmentUrl: string | null;
  attachmentName: string | null;
  attachmentMime: string | null;
  createdAt: Date;
  readAt: Date | null;
};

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

    const other = await (async () => {
      if (otherIdRaw) {
        return prisma.user.findUnique({
          where: { id: otherIdRaw },
          select: { id: true, username: true, name: true, avatarUrl: true },
        });
      }

      return prisma.user.findUnique({
        where: { username: usernameRaw },
        select: { id: true, username: true, name: true, avatarUrl: true },
      });
    })();

    if (!other) return api.json({ ok: false }, 404);
    if (other.id === me.id) return api.json({ ok: false }, 400);

    let after: Date | null = null;
    if (afterRaw) {
      const d = new Date(String(afterRaw));
      if (Number.isFinite(d.getTime())) after = d;
    }

    const findManyArgs = {
      where: {
        OR: [
          { senderId: me.id, recipientId: other.id },
          { senderId: other.id, recipientId: me.id },
        ],
        ...(after ? { createdAt: { gt: after } } : {}),
      },
      orderBy: { createdAt: "asc" },
      take: 50,
      select: {
        id: true,
        senderId: true,
        recipientId: true,
        content: true,
        attachmentUrl: true,
        attachmentName: true,
        attachmentMime: true,
        createdAt: true,
        readAt: true,
      },
    } as unknown as Parameters<typeof prisma.directMessage.findMany>[0];

    const messages = (await prisma.directMessage.findMany(findManyArgs)) as unknown as ThreadMessageRow[];

    const meUser = await prisma.user.findUnique({
      where: { id: me.id },
      select: { username: true, name: true, avatarUrl: true },
    });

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
