import { createApiResponder } from "@/lib/observability/http";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { ghAuthFetchJson, getGitHostingAuthBaseUrl } from "@/lib/gitHostingAuthClient";
import { getGitHostingInternalApiKey } from "@/lib/gitHostingInternal";
import { getServerSession } from "next-auth";
import { z } from "zod";

export const runtime = "nodejs";
function getGhAuthBaseUrl() {
  return getGitHostingAuthBaseUrl();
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

  try {
    const data = await ghAuthFetchJson({
      req,
      method: "GET",
      path: "/pats",
      searchParams: { userId: me.id },
      actorUserId: me.id,
    });
    return api.json(data, 200);
  } catch (err) {
    return api.error(err, 502, {
      error: "upstream_unreachable",
      baseUrl: getGhAuthBaseUrl(),
      details: err instanceof Error ? err.message : String(err),
    });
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

  try {
    const data = await ghAuthFetchJson({
      req,
      method: "POST",
      path: "/pats",
      actorUserId: me.id,
      body: upstreamBody,
    });
    return api.json(data, 200);
  } catch (err) {
    return api.error(err, 502, {
      error: "upstream_unreachable",
      baseUrl: getGhAuthBaseUrl(),
      details: err instanceof Error ? err.message : String(err),
    });
  }
// end POST
}
