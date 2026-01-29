import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";

import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { publishRealtimeToUser } from "@/lib/realtimePublish";
import { saveUploadedFile } from "@/lib/uploads";

type CreatedDirectMessageRow = {
  id: string;
  senderId: string;
  recipientId: string;
  content: string;
  attachmentUrl: string | null;
  attachmentName: string | null;
  attachmentMime: string | null;
  createdAt: Date;
  readAt: Date | null;
};

const MAX_MESSAGE_ATTACHMENT_BYTES = {
  image: 10 * 1024 * 1024,
  video: 50 * 1024 * 1024,
  audio: 25 * 1024 * 1024,
  file: 10 * 1024 * 1024,
} as const;

export async function POST(req: Request) {
  const session = await getServerSession(authOptions);
  const email = session?.user?.email;
  if (!email) return NextResponse.json({ ok: false }, { status: 401 });

  const me = await prisma.user.findUnique({ where: { email }, select: { id: true, username: true } });
  if (!me) return NextResponse.json({ ok: false }, { status: 401 });

  const contentType = req.headers.get("content-type") ?? "";

  let recipientId = "";
  let content = "";
  let attachmentFile: File | null = null;

  if (contentType.includes("multipart/form-data")) {
    let form: FormData;
    try {
      form = await req.formData();
    } catch {
      return NextResponse.json({ ok: false }, { status: 400 });
    }
    recipientId = String(form.get("recipientId") ?? "").trim();
    content = String(form.get("content") ?? "").trim();
    const maybeFile = form.get("attachment");
    attachmentFile = typeof File !== "undefined" && maybeFile instanceof File && maybeFile.size > 0 ? maybeFile : null;
  } else {
    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ ok: false }, { status: 400 });
    }
    recipientId = String((body as { recipientId?: unknown })?.recipientId ?? "").trim();
    content = String((body as { content?: unknown })?.content ?? "").trim();
  }

  if (!recipientId) return NextResponse.json({ ok: false }, { status: 400 });
  if (!content && !attachmentFile) return NextResponse.json({ ok: false }, { status: 400 });
  if (recipientId === me.id) return NextResponse.json({ ok: false }, { status: 400 });

  const recipient = await prisma.user.findUnique({
    where: { id: recipientId },
    select: { id: true, username: true },
  });
  if (!recipient) return NextResponse.json({ ok: false }, { status: 404 });

  let attachmentUrl: string | null = null;
  let attachmentName: string | null = null;
  let attachmentMime: string | null = null;

  if (attachmentFile) {
    attachmentName = attachmentFile.name || null;
    attachmentMime = attachmentFile.type || "application/octet-stream";

    if (attachmentMime.startsWith("image/")) {
      if (attachmentFile.size > MAX_MESSAGE_ATTACHMENT_BYTES.image) {
        return NextResponse.json({ ok: false }, { status: 413 });
      }
      attachmentUrl = await saveUploadedFile({ userId: me.id, kind: "images", file: attachmentFile });
    } else if (attachmentMime.startsWith("video/")) {
      if (attachmentFile.size > MAX_MESSAGE_ATTACHMENT_BYTES.video) {
        return NextResponse.json({ ok: false }, { status: 413 });
      }
      attachmentUrl = await saveUploadedFile({ userId: me.id, kind: "videos", file: attachmentFile });
    } else if (attachmentMime.startsWith("audio/")) {
      if (attachmentFile.size > MAX_MESSAGE_ATTACHMENT_BYTES.audio) {
        return NextResponse.json({ ok: false }, { status: 413 });
      }
      attachmentUrl = await saveUploadedFile({ userId: me.id, kind: "audio", file: attachmentFile });
    } else {
      if (attachmentFile.size > MAX_MESSAGE_ATTACHMENT_BYTES.file) {
        return NextResponse.json({ ok: false }, { status: 413 });
      }
      attachmentUrl = await saveUploadedFile({ userId: me.id, kind: "files", file: attachmentFile });
    }

    if (!attachmentUrl) {
      return NextResponse.json({ ok: false }, { status: 400 });
    }
  }

  const createArgs = {
    data: {
      senderId: me.id,
      recipientId,
      content: content || "",
      attachmentUrl,
      attachmentName,
      attachmentMime,
    },
    select: {
      id: true,
      senderId: true,
      recipientId: true,
      content: true,
      attachmentUrl: true,
      attachmentName: true,
      attachmentMime: true,
      createdAt: true,
      readAt: true,
    },
  } as unknown as Parameters<typeof prisma.directMessage.create>[0];

  const message = (await prisma.directMessage.create(createArgs)) as unknown as CreatedDirectMessageRow;

  await prisma.notification.create({
    data: {
      userId: recipientId,
      actorId: me.id,
      type: "DM",
      title: "New message",
      body: (content ? content.slice(0, 120) : attachmentName ? `Attachment: ${attachmentName}` : "Attachment"),
      href: `/messages/${me.username}`,
    },
  });

  await publishRealtimeToUser(recipientId, { type: "unread:update" });
  await publishRealtimeToUser(recipientId, { type: "dm:new", fromUserId: me.id, toUserId: recipientId });

  // Keep sender updated as well (e.g. inbox list), but chat thread can ignore own events.
  await publishRealtimeToUser(me.id, { type: "dm:new", fromUserId: me.id, toUserId: recipientId });

  return NextResponse.json(
    {
      ok: true,
      message: {
        ...message,
        createdAt: message.createdAt.toISOString(),
        readAt: message.readAt ? message.readAt.toISOString() : null,
      },
    },
    { status: 200 },
  );
}
