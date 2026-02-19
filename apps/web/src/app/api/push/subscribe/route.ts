import { getServerSession } from "next-auth";

import { authOptions } from "@/lib/auth";
import { createApiResponder } from "@/lib/observability/http";
import { upsertPushSubscription } from "@/lib/push";
import { getSessionUser } from "@/lib/userDirectory";

export const runtime = "nodejs";

type SubscribeBody = {
  endpoint?: unknown;
  keys?: { p256dh?: unknown; auth?: unknown };
};

export async function POST(req: Request) {
  const api = createApiResponder(req, "POST");

  try {
    const session = await getServerSession(authOptions);
    const me = getSessionUser(session);
    if (!me?.id) return api.json({ ok: false }, 401);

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

    await upsertPushSubscription({ userId: me.id, endpoint, p256dh, auth, userAgent });

    return api.json({ ok: true }, 200);
  } catch (err: unknown) {
    return api.error(err, 500, { ok: false });
  }
}
