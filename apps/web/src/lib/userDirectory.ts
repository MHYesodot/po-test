import { prisma } from "@/lib/prisma";

export type SessionUser = {
  id: string;
  email?: string | null;
  username?: string | null;
};

export function getSessionUser(session: unknown): SessionUser | null {
  const s = session as { user?: { id?: unknown; email?: unknown; username?: unknown } } | null;
  const id = typeof s?.user?.id === "string" ? s.user.id : null;
  if (!id) return null;

  const email = typeof s?.user?.email === "string" ? s.user.email : null;
  const username = typeof s?.user?.username === "string" ? s.user.username : null;

  return { id, email, username };
}

export async function findUserByHandle(handle: string): Promise<{ id: string; username: string } | null> {
  const normalized = handle.trim().replace(/^@+/, "").toLowerCase();
  if (!normalized) return null;

  const u = await prisma.user.findUnique({
    where: { username: normalized },
    select: { id: true, username: true },
  });

  return u ?? null;
}
