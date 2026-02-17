import { getServerSession } from "next-auth";

import { authOptions } from "@/lib/auth";
import { createApiResponder } from "@/lib/observability/http";
import { prisma } from "@/lib/prisma";

export async function GET(req: Request) {
  const api = createApiResponder(req, "GET");
  const session = await getServerSession(authOptions);
  const email = session?.user?.email;
  if (!email) return api.json({ notifications: 0, messages: 0 }, 200);

  const me = await prisma.user.findUnique({ where: { email }, select: { id: true } });
  if (!me) return api.json({ notifications: 0, messages: 0 }, 200);

  const [notifications, messages] = await Promise.all([
    prisma.notification.count({ where: { userId: me.id, readAt: null, type: { not: "DM" } } }),
    prisma.directMessage.count({ where: { recipientId: me.id, readAt: null } }),
  ]);

  return api.json({ notifications, messages }, 200);
}
