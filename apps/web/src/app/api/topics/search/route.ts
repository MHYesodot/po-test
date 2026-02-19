import { getServerSession } from "next-auth";

import { authOptions } from "@/lib/auth";
import { createApiResponder } from "@/lib/observability/http";
import { searchTopics } from "@/lib/typeaheadQueries";
import { getSessionUser } from "@/lib/userDirectory";

export async function GET(req: Request) {
  const api = createApiResponder(req, "GET");
  const session = await getServerSession(authOptions);
  const me = getSessionUser(session);
  if (!me?.id) return api.json({ topics: [] }, 200);

  const url = new URL(req.url);
  const q = (url.searchParams.get("q") ?? "").trim();
  if (q.length === 0) return api.json({ topics: [] }, 200);

  const topics = await searchTopics({ q });

  return api.json({ topics }, 200);
}
