import { getServerSession } from "next-auth";

import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { createApiResponder } from "@/lib/observability/http";

export const runtime = "nodejs";

type SubscribeBody = {
  endpoint?: unknown;
  keys?: { p256dh?: unknown; auth?: unknown };
};

export async function POST(req: Request) {
  const api = createApiResponder(req, "POST");

  try {
    const session = await getServerSession(authOptions);
    const email = session?.user?.email;
    if (!email) return api.json({ ok: false }, 401);

    const me = await prisma.user.findUnique({ where: { email }, select: { id: true } });
    if (!me) return api.json({ ok: false }, 401);

    let body: SubscribeBody;
    try {
      body = (await req.json()) as SubscribeBody;
    } catch {
      return api.json({ ok: false }, 400);
    }

    const endpoint = String(body.endpoint ?? "").trim();
    const p256dh = String(body.keys?.p256dh ?? "").trim();
    const auth = String(body.keys?.auth ?? "").trim();

    if (!endpoint || !p256dh || !auth) {
      return api.json({ ok: false, error: "Invalid subscription" }, 400);
    }

    const userAgent = req.headers.get("user-agent") ?? null;

    await prisma.pushSubscription.upsert({
      where: { endpoint },
      create: { userId: me.id, endpoint, p256dh, auth, userAgent },
      update: { userId: me.id, p256dh, auth, userAgent },
    });

    return api.json({ ok: true }, 200);
  } catch (err: unknown) {
    return api.error(err, 500, { ok: false });
  }
}
