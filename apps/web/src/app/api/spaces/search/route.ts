import { getServerSession } from "next-auth";

import { authOptions } from "@/lib/auth";
import { createApiResponder } from "@/lib/observability/http";
import { searchSpaces } from "@/lib/typeaheadQueries";

export async function GET(req: Request) {
  const api = createApiResponder(req, "GET");
  const session = await getServerSession(authOptions);
  const email = session?.user?.email;
  if (!email) return api.json({ spaces: [] }, 200);

  const url = new URL(req.url);
  const q = (url.searchParams.get("q") ?? "").trim();
  if (q.length === 0) return api.json({ spaces: [] }, 200);

  // Only return a lightweight set for client typeahead.
  const spaces = await searchSpaces({ q });

  return api.json({ spaces }, 200);
}
