import { getServerSession } from "next-auth";

import { authOptions } from "@/lib/auth";
import { createApiResponder } from "@/lib/observability/http";
import { deletePushSubscription } from "@/lib/push";
import { getSessionUser } from "@/lib/userDirectory";

export const runtime = "nodejs";

type UnsubscribeBody = {
  endpoint?: unknown;
};

export async function POST(req: Request) {
  const api = createApiResponder(req, "POST");

  try {
    const session = await getServerSession(authOptions);
    const me = getSessionUser(session);
    if (!me?.id) return api.json({ ok: false }, 401);

    let body: UnsubscribeBody;
    try {
      body = (await req.json()) as UnsubscribeBody;
    } catch {
      return api.json({ ok: false }, 400);
    }

    const endpoint = String(body.endpoint ?? "").trim();
    if (!endpoint) return api.json({ ok: false }, 400);

    await deletePushSubscription({ userId: me.id, endpoint });
    return api.json({ ok: true }, 200);
  } catch (err: unknown) {
    return api.error(err, 500, { ok: false });
  }
}
