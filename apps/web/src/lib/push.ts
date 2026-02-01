import webpush from "web-push";

import { prisma } from "@/lib/prisma";

export type PushPayload = {
  title: string;
  body?: string;
  url?: string;
};

function getVapidConfig() {
  const publicKey = process.env.VAPID_PUBLIC_KEY || process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  const subject = process.env.VAPID_SUBJECT || "mailto:admin@getcodeza.com";

  if (!publicKey || !privateKey) return null;
  return { publicKey, privateKey, subject };
}

function ensureWebPushConfigured() {
  const cfg = getVapidConfig();
  if (!cfg) return null;

  webpush.setVapidDetails(cfg.subject, cfg.publicKey, cfg.privateKey);
  return cfg;
}

export async function sendPushToUser(userId: string, payload: PushPayload) {
  const cfg = ensureWebPushConfigured();
  if (!cfg) return; // push not configured

  const subs = await prisma.pushSubscription.findMany({
    where: { userId },
    select: { id: true, endpoint: true, p256dh: true, auth: true },
  });

  if (subs.length === 0) return;

  const body = JSON.stringify(payload);

  await Promise.all(
    subs.map(async (s) => {
      try {
        await webpush.sendNotification(
          {
            endpoint: s.endpoint,
            keys: {
              p256dh: s.p256dh,
              auth: s.auth,
            },
          },
          body,
        );
      } catch (err: unknown) {
        const statusCode =
          typeof err === "object" && err !== null && "statusCode" in err
            ? (err as { statusCode?: number }).statusCode
            : undefined;
        // Drop dead subscriptions.
        if (statusCode === 404 || statusCode === 410) {
          await prisma.pushSubscription.delete({ where: { id: s.id } });
        }
      }
    }),
  );
}
