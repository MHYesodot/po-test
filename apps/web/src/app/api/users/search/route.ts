import { getServerSession } from "next-auth";

import { authOptions } from "@/lib/auth";
import { createApiResponder } from "@/lib/observability/http";
import { searchUsers } from "@/lib/typeaheadQueries";
import { getSessionUser } from "@/lib/userDirectory";

export async function GET(req: Request) {
  const api = createApiResponder(req, "GET");
  const session = await getServerSession(authOptions);
  const me = getSessionUser(session);
  if (!me?.id) return api.json({ users: [] }, 200);

  const url = new URL(req.url);
  const q = (url.searchParams.get("q") ?? "").trim();
  if (q.length === 0) return api.json({ users: [] }, 200);

  const users = await searchUsers({ meId: me.id, q });

  return api.json({ users }, 200);
}
