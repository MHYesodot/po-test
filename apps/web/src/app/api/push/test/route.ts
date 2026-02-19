import { getServerSession } from "next-auth";

import { authOptions } from "@/lib/auth";
import { sendPushToUser } from "@/lib/push";
import { createApiResponder } from "@/lib/observability/http";
import { getSessionUser } from "@/lib/userDirectory";

export const runtime = "nodejs";

export async function POST(req: Request) {
  const api = createApiResponder(req, "POST");

  try {
    const session = await getServerSession(authOptions);
    const me = getSessionUser(session);
    if (!me?.id) return api.json({ ok: false }, 401);

    await sendPushToUser(me.id, {
      title: "Test notification",
      body: "Web Push is working.",
      url: "/",
    });

    return api.json({ ok: true }, 200);
  } catch (err: unknown) {
    return api.error(err, 500, { ok: false });
  }
}
