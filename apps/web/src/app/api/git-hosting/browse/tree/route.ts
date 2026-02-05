import { NextResponse } from "next/server";

import { browseTree } from "@/lib/ghBrowse";
import { getInternalUserIdFromSession } from "@/lib/internalUser";

export const runtime = "nodejs";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const owner = (url.searchParams.get("owner") ?? "").trim();
  const name = (url.searchParams.get("name") ?? "").trim();
  const ref = (url.searchParams.get("ref") ?? "").trim();
  const path = (url.searchParams.get("path") ?? "").trim();

  if (!owner || !name) {
    return NextResponse.json({ error: "invalid_request" }, { status: 400 });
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
    return NextResponse.json(tree);
  } catch (err: unknown) {
    const status =
      typeof err === "object" && err && "status" in err && typeof (err as { status?: unknown }).status === "number"
        ? ((err as { status: number }).status ?? 500)
        : 500;

    return NextResponse.json({ error: "browse_failed" }, { status });
  }
}
