import { getServerSession } from "next-auth";

import { authOptions } from "@/lib/auth";
import { createApiResponder } from "@/lib/observability/http";
import { prisma } from "@/lib/prisma";
import { publishRealtimeToUser } from "@/lib/realtimePublish";
import { sendPushToUser } from "@/lib/push";

function splitUsernames(raw: string) {
  return raw
    .split(/[\s,]+/g)
    .map((s) => s.trim())
    .filter(Boolean)
    .map((s) => (s.startsWith("@") ? s.slice(1) : s));
}

function getAllowedMediaBase(): string[] {
  const bases = [process.env.MINIO_PUBLIC_URL, process.env.MINIO_ENDPOINT]
    .filter((x): x is string => Boolean(x))
    .map((x) => x.replace(/\/$/, ""));
  return Array.from(new Set(bases));
}

function isAllowedAttachmentUrl(url: string) {
  if (!url) return false;
  // Allow same-origin media proxy URLs.
  if (url.startsWith("/api/media/")) return true;

  // Other relative URLs are disallowed: attachments should be public URLs.
  if (url.startsWith("/")) return false;

  const bases = getAllowedMediaBase();
  if (bases.length === 0) return true; // best-effort

  return bases.some((b) => url.startsWith(`${b}/`));
}

export async function POST(req: Request) {
  const api = createApiResponder(req, "POST");

  try {
    const session = await getServerSession(authOptions);
    const email = session?.user?.email;
    if (!email) return api.json({ ok: false }, 401);

    const me = await prisma.user.findUnique({ where: { email }, select: { id: true, username: true } });
    if (!me) return api.json({ ok: false }, 401);

    const contentType = req.headers.get("content-type") ?? "";

    let recipientsRaw = "";
    let spaceSlug = "";
    let content = "";
    let attachmentUrl = "";
    let attachmentName = "";
    let attachmentMime = "";

    if (contentType.includes("multipart/form-data")) {
      let form: FormData;
      try {
        form = await req.formData();
      } catch {
        return api.json({ ok: false }, 400);
      }

      recipientsRaw = String(form.get("recipients") ?? "").trim();
      spaceSlug = String(form.get("spaceSlug") ?? "").trim();
      content = String(form.get("content") ?? "").trim();
      attachmentUrl = String(form.get("attachmentUrl") ?? "").trim();
      attachmentName = String(form.get("attachmentName") ?? "").trim();
      attachmentMime = String(form.get("attachmentMime") ?? "").trim();
    } else {
      let body: unknown;
      try {
        body = await req.json();
      } catch {
        return api.json({ ok: false }, 400);
      }

      recipientsRaw = String((body as { recipients?: unknown })?.recipients ?? "").trim();
      spaceSlug = String((body as { spaceSlug?: unknown })?.spaceSlug ?? "").trim();
      content = String((body as { content?: unknown })?.content ?? "").trim();
      attachmentUrl = String((body as { attachmentUrl?: unknown })?.attachmentUrl ?? "").trim();
      attachmentName = String((body as { attachmentName?: unknown })?.attachmentName ?? "").trim();
      attachmentMime = String((body as { attachmentMime?: unknown })?.attachmentMime ?? "").trim();
    }

    if (!attachmentUrl || !attachmentMime) return api.json({ ok: false }, 400);
    if (!attachmentMime.startsWith("image/")) return api.json({ ok: false }, 400);
    if (!isAllowedAttachmentUrl(attachmentUrl)) return api.json({ ok: false }, 400);

    const usernames = splitUsernames(recipientsRaw).filter((u) => u !== me.username);

    const recipientIds = new Set<string>();

    if (usernames.length > 0) {
      const unique = Array.from(new Set(usernames)).slice(0, 25);
      const users = await prisma.user.findMany({
        where: { username: { in: unique } },
        select: { id: true },
      });
      for (const u of users) recipientIds.add(u.id);
    }

    if (spaceSlug) {
      const space = await prisma.space.findUnique({ where: { slug: spaceSlug }, select: { id: true, type: true } });
      if (!space) return api.json({ ok: false }, 404);

      // Sharing to a group/page means: forward as DMs to members.
      // Permission: group members can share to their group; pages require follow OR membership.
      const canShare = await (async () => {
        const member = await prisma.spaceMember.findFirst({ where: { spaceId: space.id, userId: me.id }, select: { id: true } });
        if (member) return true;
        if (space.type === "PAGE") {
          const follow = await prisma.spaceFollow.findFirst({ where: { spaceId: space.id, userId: me.id }, select: { id: true } });
          return Boolean(follow);
        }
        return false;
      })();

      if (!canShare) return api.json({ ok: false }, 403);

      const members = await prisma.spaceMember.findMany({
        where: { spaceId: space.id, userId: { not: me.id } },
        select: { userId: true },
        take: 50,
      });

      for (const m of members) recipientIds.add(m.userId);
    }

    const ids = Array.from(recipientIds).filter((id) => id !== me.id).slice(0, 50);
    if (ids.length === 0) return api.json({ ok: false }, 400);

    const now = new Date();

    await prisma.directMessage.createMany({
      data: ids.map((id) => ({
        senderId: me.id,
        recipientId: id,
        content: content || "",
        attachmentUrl,
        attachmentName: attachmentName || null,
        attachmentMime,
        createdAt: now,
      })),
    });

    await Promise.all(ids.map((id) => publishRealtimeToUser(id, { type: "unread:update" })));
    await Promise.all(ids.map((id) => publishRealtimeToUser(id, { type: "dm:new", fromUserId: me.id, toUserId: id })));
    await Promise.all(ids.map((id) => publishRealtimeToUser(me.id, { type: "dm:new", fromUserId: me.id, toUserId: id })));

    await Promise.all(
      ids.map((id) =>
        sendPushToUser(id, {
          title: `Message from @${me.username}`,
          body: attachmentName ? `Attachment: ${attachmentName}` : (content ? content.slice(0, 120) : "Attachment"),
          url: `/messages/${me.username}`,
        }),
      ),
    );

    return api.json({ ok: true, sent: ids.length }, 200);
  } catch (err: unknown) {
    return api.error(err, 500, { ok: false });
  }
}
