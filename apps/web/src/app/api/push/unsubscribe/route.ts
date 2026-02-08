import { getServerSession } from "next-auth";

import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { createApiResponder } from "@/lib/observability/http";

export const runtime = "nodejs";

type UnsubscribeBody = {
  endpoint?: unknown;
};

export async function POST(req: Request) {
  const api = createApiResponder(req, "POST");

  try {
    const session = await getServerSession(authOptions);
    const email = session?.user?.email;
    if (!email) return api.json({ ok: false }, 401);

    const me = await prisma.user.findUnique({ where: { email }, select: { id: true } });
    if (!me) return api.json({ ok: false }, 401);

    let body: UnsubscribeBody;
    try {
      body = (await req.json()) as UnsubscribeBody;
    } catch {
      return api.json({ ok: false }, 400);
    }

    const endpoint = String(body.endpoint ?? "").trim();
    if (!endpoint) return api.json({ ok: false }, 400);

    await prisma.pushSubscription.deleteMany({ where: { userId: me.id, endpoint } });
    return api.json({ ok: true }, 200);
  } catch (err: unknown) {
    return api.error(err, 500, { ok: false });
  }
}
