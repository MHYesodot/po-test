import { getServerSession } from "next-auth";

import { authOptions } from "@/lib/auth";
import { createApiResponder } from "@/lib/observability/http";
import { getSessionUser } from "@/lib/userDirectory";
import { listInboxThreads } from "@/lib/internalMessagesQueries";

export const runtime = "nodejs";

export async function GET(req: Request) {
  const api = createApiResponder(req, "GET");

  try {
    const session = await getServerSession(authOptions);
    const me = getSessionUser(session);
    if (!me?.id || !me.username) return api.json({ ok: false }, 401);

    const threads = await listInboxThreads({ meId: me.id });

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
