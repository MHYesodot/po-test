import { createApiResponder } from "@/lib/observability/http";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { buildGitHostingInternalHeaders, getGitHostingInternalApiKey } from "@/lib/gitHostingInternal";
import { getServerSession } from "next-auth";
import { z } from "zod";

export const runtime = "nodejs";
function getGhAuthBaseUrl() {
  return process.env.GH_AUTH_BASE_URL ?? "http://localhost:7102";
}
function getInternalApiKey() {
  return getGitHostingInternalApiKey();
}
const createBodySchema = z.object({
  name: z.string().min(1).max(100).optional(),
  scopes: z.array(z.enum(["REPO_READ", "REPO_WRITE", "REPO_ADMIN"]))
    .min(1)
    .optional(),
  expiresAt: z.string().datetime().optional(),
});
type CreateBody = z.infer<typeof createBodySchema>;

export async function GET(req: Request) {
  const api = createApiResponder(req, "GET");
  const session = await getServerSession(authOptions);
  const email = session?.user?.email;
  if (!email) return api.json({ error: "unauthorized" }, 401);

  const me = await prisma.user.findUnique({ where: { email }, select: { id: true } });
  if (!me) return api.json({ error: "unauthorized" }, 401);

  const apiKey = getInternalApiKey();
  if (!apiKey) return api.json({ error: "missing_config" }, 500);

  const url = new URL("/pats", getGhAuthBaseUrl());
  url.searchParams.set("userId", me.id);

  let res: Response;
  try {
    res = await fetch(url.toString(), {
      method: "GET",
      headers: {
        accept: "application/json",
        ...buildGitHostingInternalHeaders({ apiKey, req, actorUserId: me.id }),
      },
      cache: "no-store",
    });
  } catch (err) {
    return api.error(err, 502, {
      error: "upstream_unreachable",
      baseUrl: getGhAuthBaseUrl(),
      details: err instanceof Error ? err.message : String(err),
    });
  }
  const text = await res.text();
  if (!res.ok) {
    return api.json({ error: "upstream_error", details: text }, 502);
  }

  try {
    return api.json(JSON.parse(text), 200);
  } catch {
    return api.json({ error: "upstream_invalid_json" }, 502);
  }
// end GET
}

export async function POST(req: Request) {
  const api = createApiResponder(req, "POST");
  const session = await getServerSession(authOptions);
  const email = session?.user?.email;
  if (!email) return api.json({ error: "unauthorized" }, 401);

  const me = await prisma.user.findUnique({ where: { email }, select: { id: true, username: true } });
  if (!me) return api.json({ error: "unauthorized" }, 401);

  const apiKey = getInternalApiKey();
  if (!apiKey) return api.json({ error: "missing_config" }, 500);

  let body: CreateBody;
  try {
    body = createBodySchema.parse(await req.json());
  } catch {
    return api.json({ error: "invalid_request" }, 400);
  }

  const url = new URL("/pats", getGhAuthBaseUrl());
  const name = body.name?.trim() || "Codeza Git";
  // Least-privilege default: read-only unless explicitly requested.
  const scopes = body.scopes && body.scopes.length > 0 ? body.scopes : (["REPO_READ"] as const);

  const upstreamBody = {
    userId: me.id,
    userHandle: me.username,
    name,
    scopes,
    expiresAt: body.expiresAt,
  };

  let res: Response;
  try {
    res = await fetch(url.toString(), {
      method: "POST",
      headers: {
        accept: "application/json",
        "content-type": "application/json",
        ...buildGitHostingInternalHeaders({ apiKey, req, actorUserId: me.id }),
      },
      body: JSON.stringify(upstreamBody),
    });
  } catch (err) {
    return api.error(err, 502, {
      error: "upstream_unreachable",
      baseUrl: getGhAuthBaseUrl(),
      details: err instanceof Error ? err.message : String(err),
    });
  }

  const text = await res.text();
  if (!res.ok) return api.json({ error: "upstream_error", details: text }, 502);
  try {
    return api.json(JSON.parse(text), 200);
  } catch {
    return api.json({ error: "upstream_invalid_json" }, 502);
  }
// end POST
}
