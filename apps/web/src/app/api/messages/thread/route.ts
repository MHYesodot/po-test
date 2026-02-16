import { getServerSession } from "next-auth";

import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { createApiResponder } from "@/lib/observability/http";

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
    const email = session?.user?.email;
    if (!email) return api.json({ ok: false }, 401);

    const me = await prisma.user.findUnique({ where: { email }, select: { id: true } });
    if (!me) return api.json({ ok: false }, 401);

    const otherId = String(api.url.searchParams.get("otherId") ?? "").trim();
    const afterRaw = api.url.searchParams.get("after");

    if (!otherId) return api.json({ ok: false }, 400);
    if (otherId === me.id) return api.json({ ok: false }, 400);

    let after: Date | null = null;
    if (afterRaw) {
      const d = new Date(String(afterRaw));
      if (Number.isFinite(d.getTime())) after = d;
    }

    const findManyArgs = {
      where: {
        OR: [
          { senderId: me.id, recipientId: otherId },
          { senderId: otherId, recipientId: me.id },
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

    return api.json(
      {
        ok: true,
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
