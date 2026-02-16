import bcrypt from "bcryptjs";

import { prisma } from "@/lib/prisma";
import { createApiResponder } from "@/lib/observability/http";

export async function POST(req: Request) {
  const api = createApiResponder(req, "POST");

  try {
    const body = (await req.json().catch(() => null)) as
    | {
        email?: string;
        username?: string;
        password?: string;
        name?: string;
      }
    | null;

  const email = body?.email?.trim().toLowerCase() ?? "";
  const username = body?.username?.trim() ?? "";
  const password = body?.password ?? "";
  const name = body?.name?.trim() || null;

  if (!email || !username || !password) {
    return api.json({ error: "Missing fields" }, 400);
  }

  if (password.length < 8) {
    return api.json({ error: "Password too short" }, 400);
  }

  const existing = await prisma.user.findFirst({
    where: { OR: [{ email }, { username }] },
    select: { id: true },
  });
  if (existing) {
    return api.json({ error: "User already exists" }, 409);
  }

  const passwordHash = await bcrypt.hash(password, 12);

  const user = await prisma.user.create({
    data: {
      email,
      username,
      name,
      passwordHash,
    },
    select: { id: true, email: true, username: true },
  });

    return api.json({ user }, 201);
  } catch (err: unknown) {
    return api.error(err, 500, { error: "signup_failed" });
  }
}
