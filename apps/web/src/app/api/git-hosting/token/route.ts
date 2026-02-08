import { getServerSession } from "next-auth";
import { SignJWT } from "jose";

import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { createApiResponder } from "@/lib/observability/http";

export const runtime = "nodejs";

export async function POST(req: Request) {
  const api = createApiResponder(req, "POST");
  try {
    const secret = process.env.GH_AUTH_JWT_SECRET;
    if (!secret || secret.length < 16) return api.json({ error: "missing_config" }, 500);

    const session = await getServerSession(authOptions);
    const email = session?.user?.email;
    if (!email) return api.json({ error: "unauthorized" }, 401);

    const user = await prisma.user.findUnique({ where: { email }, select: { id: true, username: true } });
    if (!user) return api.json({ error: "unauthorized" }, 401);

    const ttlSeconds = Number(process.env.GH_AUTH_ACCESS_TOKEN_TTL_SECONDS ?? 3600);
    const expiresIn = Number.isFinite(ttlSeconds) && ttlSeconds >= 60 ? Math.floor(ttlSeconds) : 3600;

    const accessToken = await new SignJWT({ handle: user.username })
      .setProtectedHeader({ alg: "HS256", typ: "JWT" })
      .setSubject(user.id)
      .setIssuedAt()
      .setExpirationTime(Math.floor(Date.now() / 1000) + expiresIn)
      .sign(new TextEncoder().encode(secret));

    return api.json({ token_type: "Bearer", access_token: accessToken, expires_in: expiresIn }, 200);
  } catch (err: unknown) {
    return api.error(err, 500, { error: "internal_error" });
  }
}
