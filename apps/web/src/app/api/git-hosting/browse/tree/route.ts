import { browseTree } from "@/lib/ghBrowse";
import { getInternalUserIdFromSession } from "@/lib/internalUser";
import { createApiResponder } from "@/lib/observability/http";

export const runtime = "nodejs";

export async function GET(req: Request) {
  const api = createApiResponder(req, "GET");

  const owner = (api.url.searchParams.get("owner") ?? "").trim();
  const name = (api.url.searchParams.get("name") ?? "").trim();
  const ref = (api.url.searchParams.get("ref") ?? "").trim();
  const path = (api.url.searchParams.get("path") ?? "").trim();

  if (!owner || !name) {
    return api.json({ error: "invalid_request" }, 400);
  }

  const internalUserId = await getInternalUserIdFromSession();

  try {
    const tree = await browseTree({
      owner,
      name,
      ref: ref || undefined,
      path: path || undefined,
      withLastCommit: false,
      internalUserId,
    });
    return api.json(tree, 200);
  } catch (err: unknown) {
    const status =
      typeof err === "object" && err && "status" in err && typeof (err as { status?: unknown }).status === "number"
        ? ((err as { status: number }).status ?? 500)
        : 500;

    return api.error(err, status, { error: "browse_failed" });
  }
}
