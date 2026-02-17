import { getServerSession } from "next-auth";

import { authOptions } from "@/lib/auth";
import { createApiResponder } from "@/lib/observability/http";
import { prisma } from "@/lib/prisma";

export async function GET(req: Request) {
  const api = createApiResponder(req, "GET");
  const session = await getServerSession(authOptions);
  const email = session?.user?.email;
  if (!email) return api.json({ topics: [] }, 200);

  const url = new URL(req.url);
  const q = (url.searchParams.get("q") ?? "").trim();
  if (q.length === 0) return api.json({ topics: [] }, 200);

  const me = await prisma.user.findUnique({ where: { email }, select: { id: true } });
  if (!me) return api.json({ topics: [] }, 200);

  const topics = await prisma.topic.findMany({
    where: {
      OR: [
        { slug: { contains: q.toLowerCase(), mode: "insensitive" } },
        { name: { contains: q, mode: "insensitive" } },
      ],
    },
    orderBy: [{ name: "asc" }],
    take: 10,
    select: { name: true, slug: true },
  });

  return api.json({ topics }, 200);
}
