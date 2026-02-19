import { getServerSession } from "next-auth";

import { authOptions } from "@/lib/auth";
import { createApiResponder } from "@/lib/observability/http";
import { getUnreadCounts } from "@/lib/typeaheadQueries";
import { getSessionUser } from "@/lib/userDirectory";

export async function GET(req: Request) {
  const api = createApiResponder(req, "GET");
  const session = await getServerSession(authOptions);
  const me = getSessionUser(session);
  if (!me?.id) return api.json({ notifications: 0, messages: 0 }, 200);

  const { notifications, messages } = await getUnreadCounts({ meId: me.id });

  return api.json({ notifications, messages }, 200);
}
