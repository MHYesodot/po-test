export type RealtimeEvent =
  | { type: "unread:update" }
  | { type: "dm:new"; fromUserId: string; toUserId: string }
  | { type: "feed:new-post"; postId: string; authorId: string };

function getPublishConfig() {
  const url = process.env.REALTIME_PUBLISH_URL ?? "https://exciting-anywhere-sleeve-greetings.trycloudflare.com:8787/publish";
  const secret = process.env.REALTIME_PUBLISH_SECRET ?? "";
  return { url, secret };
}

export async function publishRealtimeToUser(userId: string, event: RealtimeEvent) {
  const { url, secret } = getPublishConfig();
  if (!secret) return;

  try {
    await fetch(url, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${secret}`,
      },
      body: JSON.stringify({ kind: "user", userId, event }),
      cache: "no-store",
    });
  } catch {
    // best-effort only
  }
}

export async function broadcastRealtimeEvent(event: RealtimeEvent) {
  const { url, secret } = getPublishConfig();
  if (!secret) return;

  try {
    await fetch(url, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${secret}`,
      },
      body: JSON.stringify({ kind: "broadcast", event }),
      cache: "no-store",
    });
  } catch {
    // best-effort only
  }
}
